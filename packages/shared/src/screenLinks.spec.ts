import { expect, test } from "vitest";
import { resolveScreenLink } from "./screenLinks.js";

const screens = new Set([
  "screens/home.html",
  "screens/booking/start.html",
  "screens/booking/confirm.html",
  "screens/booking/mobile/start.html",
  "screens/my plans/café.html",
]);

const source = "screens/booking/start.html";

test("resolves available targets in the same, parent, and child folders", () => {
  expect(resolveScreenLink(source, "confirm.html", screens)).toStrictEqual({ kind: "screen", path: "screens/booking/confirm.html" });
  expect(resolveScreenLink(source, "./confirm.html", screens)).toStrictEqual({ kind: "screen", path: "screens/booking/confirm.html" });
  expect(resolveScreenLink(source, "../home.html", screens)).toStrictEqual({ kind: "screen", path: "screens/home.html" });
  expect(resolveScreenLink(source, "mobile/start.html", screens)).toStrictEqual({ kind: "screen", path: "screens/booking/mobile/start.html" });
  expect(resolveScreenLink("screens/home.html", "booking/mobile/../confirm.html", screens)).toStrictEqual({
    kind: "screen",
    path: "screens/booking/confirm.html",
  });
});

test("removes a fragment and a query before it resolves the path", () => {
  expect(resolveScreenLink(source, "confirm.html#summary", screens)).toStrictEqual({ kind: "screen", path: "screens/booking/confirm.html" });
  expect(resolveScreenLink(source, "confirm.html?step=2", screens)).toStrictEqual({ kind: "screen", path: "screens/booking/confirm.html" });
  expect(resolveScreenLink(source, "confirm.html?step=2#summary", screens)).toStrictEqual({ kind: "screen", path: "screens/booking/confirm.html" });
});

test("an encoded separator does not split the path, so it matches no screen", () => {
  expect(resolveScreenLink(source, "mobile%2Fstart.html", screens)).toStrictEqual({ kind: "unavailable", reason: "missing" });
  expect(resolveScreenLink(source, "mobile%2fstart.html", screens)).toStrictEqual({ kind: "unavailable", reason: "missing" });
  expect(resolveScreenLink(source, "mobile%5Cstart.html", screens)).toStrictEqual({ kind: "unavailable", reason: "missing" });
  expect(resolveScreenLink(source, "mobile/start.html", screens)).toStrictEqual({ kind: "screen", path: "screens/booking/mobile/start.html" });
});

test("decodes percent-encoded paths and ignores surrounding whitespace", () => {
  expect(resolveScreenLink(source, "../my%20plans/caf%C3%A9.html", screens)).toStrictEqual({ kind: "screen", path: "screens/my plans/café.html" });
  expect(resolveScreenLink(source, "  ../my plans/café.html\n", screens)).toStrictEqual({ kind: "screen", path: "screens/my plans/café.html" });
  expect(resolveScreenLink("screens/my plans/café.html", "../home.html", screens)).toStrictEqual({ kind: "screen", path: "screens/home.html" });
  expect(resolveScreenLink(source, "confirm%2ehtml", screens)).toStrictEqual({ kind: "screen", path: "screens/booking/confirm.html" });
  expect(resolveScreenLink(source, "%2e%2e/home.html", screens)).toStrictEqual({ kind: "screen", path: "screens/home.html" });
});

test("a link to its own screen is available", () => {
  expect(resolveScreenLink(source, "start.html", screens)).toStrictEqual({ kind: "screen", path: source });
  expect(resolveScreenLink(source, "#top", screens)).toStrictEqual({ kind: "screen", path: source });
});

test("an empty value or a value with only whitespace is unavailable as empty", () => {
  for (const value of ["", "   ", "\t\n "]) {
    expect(resolveScreenLink(source, value, screens), JSON.stringify(value)).toStrictEqual({ kind: "unavailable", reason: "empty" });
  }
});

test("URLs with a scheme or host and absolute paths are unavailable as external", () => {
  for (const value of [
    "https://example.com/screens/home.html",
    "mailto:team@example.com",
    "javascript:void(0)",
    "//cdn.example.com/home.html",
    "\\\\server/home.html",
    "/screens/home.html",
    "\\screens\\home.html",
    " /screens/home.html",
  ]) {
    expect(resolveScreenLink(source, value, screens), value).toStrictEqual({ kind: "unavailable", reason: "external" });
  }
});

test("paths outside the screens folder or to files that are not HTML are unavailable as not-a-screen", () => {
  for (const value of [
    "../../styles/app.css",
    "../../index.html",
    "../../../outside.html",
    "../../../../../../etc/passwd.html",
    "confirm.css",
    "logo.png",
    "mobile/",
    "..",
    ".",
  ]) {
    expect(resolveScreenLink(source, value, screens), value).toStrictEqual({ kind: "unavailable", reason: "not-a-screen" });
  }
});

test("a screen path that is not known is unavailable as missing", () => {
  for (const value of ["deleted.html", "Confirm.html", "mobile/confirm.html", "../booking.html", "caf%E9.html"]) {
    expect(resolveScreenLink(source, value, screens), value).toStrictEqual({ kind: "unavailable", reason: "missing" });
  }
  expect(resolveScreenLink(source, "confirm.html", new Set())).toStrictEqual({ kind: "unavailable", reason: "missing" });
});

test("treats an upper-case HTML extension as a screen, like screen discovery", () => {
  const upper = new Set(["screens/booking/LEGACY.HTML"]);
  expect(resolveScreenLink(source, "LEGACY.HTML", upper)).toStrictEqual({ kind: "screen", path: "screens/booking/LEGACY.HTML" });
});
