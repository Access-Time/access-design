import { expect, test } from "vitest";
import { cssString, resolveReference, resolveCssUrls, resolveInlineStyleUrls, resolveSrcset } from "./resourceUrls";
const base = new URL("http://localhost/design/screens/a.html");

test("resolves relative resources and preserves fragments and inline resources", () => {
  expect(resolveReference(" ../assets/a.png ", base)).toBe("http://localhost/design/assets/a.png");
  for (const value of ["", "#icon", "data:image/png;base64,abc", "blob:abc", "about:blank"]) {
    expect(resolveReference(value, base)).toBe(value);
  }
  expect(resolveReference("http://[invalid", base)).toBe("http://[invalid");
  expect(resolveReference("a.png", base, (url) => `${url.href}?v=2`)).toBe("http://localhost/design/screens/a.png?v=2");
});

test("leaves URLs with a scheme or a host unchanged and does not track them", () => {
  const link = (url: URL): string => `${url.href}?v=2`;
  for (const value of ["HTTPS://Example.com/a.png", "//cdn.example.com/a.png", "mailto:a@example.com"]) {
    expect(resolveReference(value, base, link)).toBe(value);
  }
  expect(resolveReference("/design/assets/a.png", base, link)).toBe("http://localhost/design/assets/a.png?v=2");
});

test("resolves serialized and inline CSS URLs including escaped characters", () => {
  expect(resolveCssUrls('background: url("../assets/a.png")', base)).toBe('background: url("http://localhost/design/assets/a.png")');
  expect(resolveInlineStyleUrls("background:url('../a.png'); mask:url(#icon)", base)).toBe('background:url("http://localhost/design/a.png"); mask:url("#icon")');
  expect(resolveCssUrls('url("a\\20 b.png")', base)).toBe('url("http://localhost/design/screens/a%20b.png")');
  expect(cssString('a"b\\c\nd')).toBe('"a\\"b\\\\c\\a d"');
});

test("replaces a zero, surrogate, or out-of-range hex escape with U+FFFD", () => {
  const replaced = "http://localhost/design/screens/a%EF%BF%BD.png";
  const cases = [
    { hex: "10FFFF", resolved: "http://localhost/design/screens/a%F4%8F%BF%BF.png" },
    { hex: "110000", resolved: replaced },
    { hex: "0", resolved: replaced },
    { hex: "D800", resolved: replaced },
  ];
  for (const { hex, resolved } of cases) {
    expect(resolveCssUrls(`url("a\\${hex}.png")`, base)).toBe(`url("${resolved}")`);
    expect(resolveInlineStyleUrls(`background: url(a\\${hex}.png)`, base)).toBe(`background: url("${resolved}")`);
    expect(resolveInlineStyleUrls(`background: url('a\\${hex}.png')`, base)).toBe(`background: url("${resolved}")`);
  }
});

test("reads escape whitespace, line continuations, and escaped delimiters as CSS does", () => {
  // One CSS whitespace after hex digits belongs to the escape. CRLF counts as one whitespace.
  expect(resolveInlineStyleUrls('url("#a\\41\r\nb")', base)).toBe('url("#aAb")');
  expect(resolveInlineStyleUrls(`url(a\\41 b.png)`, base)).toBe('url("http://localhost/design/screens/aAb.png")');
  // A no-break space is not CSS whitespace, so it stays in the URL.
  expect(resolveInlineStyleUrls('url("a\\41\u00a0b.png")', base)).toBe('url("http://localhost/design/screens/aA%C2%A0b.png")');
  // An escaped newline inside a string is a line continuation.
  expect(resolveInlineStyleUrls('url("a\\\nb.png")', base)).toBe('url("http://localhost/design/screens/ab.png")');
  expect(resolveInlineStyleUrls('url("a\\\fb.png")', base)).toBe('url("http://localhost/design/screens/ab.png")');
  // An unquoted URL can escape its closing parenthesis and whitespace.
  expect(resolveInlineStyleUrls("url(a\\)b.png)", base)).toBe('url("http://localhost/design/screens/a)b.png")');
  expect(resolveInlineStyleUrls("url(a\\ )", base)).toBe('url("http://localhost/design/screens/a")');
});

test("preserves srcset descriptors and whitespace", () => {
  expect(resolveSrcset(" a.png 1x, ../b.png 2x", base)).toBe(" http://localhost/design/screens/a.png 1x, http://localhost/design/b.png 2x");
  expect(resolveSrcset("", base)).toBe("");
});

test("preserves data URLs and embedded commas while rewriting the other candidates", () => {
  expect(resolveSrcset("data:image/png;base64,AAAA 1x, icon.png 2x", base)).toBe("data:image/png;base64,AAAA 1x, http://localhost/design/screens/icon.png 2x");
  expect(resolveSrcset("a,b.png 1x, c.png,", base)).toBe("http://localhost/design/screens/a,b.png 1x, http://localhost/design/screens/c.png,");
});
