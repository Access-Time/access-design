import { describe, expect, test } from "vitest";
import { attributeAction, isLocalReference, isStylesheetLink, type AttributeAction } from "./resourceRules.js";

describe("attributeAction", () => {
  test.each([
    ["button", "onclick", "run()"],
    ["body", "onload", "run()"],
    ["div", "ONMOUSEOVER", "run()"],
    ["iframe", "srcdoc", "<p>Nested</p>"],
    ["input", "autofocus", ""],
    ["a", "href", "javascript:alert(1)"],
    ["a", "href", "  JavaScript:alert(1)"],
    ["form", "action", "javascript:void 0"],
    ["img", "src", "javascript:run()"],
    ["use", "xlink:href", "javascript:run()"],
  ])("removes active content: <%s %s=%j>", (element, attribute, value) => {
    expect(attributeAction(element, attribute, value)).toBe("remove");
  });

  test.each<[string, string, AttributeAction]>([
    ["img", "src", "load"],
    ["video", "poster", "load"],
    ["body", "background", "load"],
    ["td", "background", "load"],
    ["track", "src", "load"],
    ["input", "src", "load"],
    ["my-avatar", "src", "load"],
    ["use", "xlink:href", "load"],
    ["image", "href", "load"],
    ["feImage", "href", "load"],
    ["linearGradient", "href", "load"],
    ["a", "href", "navigate"],
    ["AREA", "href", "navigate"],
    ["a", "xlink:href", "navigate"],
    ["form", "action", "navigate"],
    ["button", "formaction", "navigate"],
    ["blockquote", "cite", "navigate"],
    ["img", "longdesc", "navigate"],
  ])("tells loaded resources from navigation targets: <%s %s>", (element, attribute, action) => {
    expect(attributeAction(element, attribute, "file.html")).toBe(action);
  });

  test.each<[string, string, string, AttributeAction]>([
    ["img", "srcset", "a.png 2x", "srcset"],
    ["link", "imagesrcset", "a.png 2x", "srcset"],
    ["div", "style", "background: url(a.png)", "style"],
    ["div", "class", "javascript:card", "keep"],
    ["a", "title", "javascript:x", "keep"],
    ["p", "data-href", "x.html", "keep"],
    ["input", "value", "on", "keep"],
  ])("sends srcset and inline styles to their own resolvers and keeps other attributes: <%s %s=%j>", (element, attribute, value, action) => {
    expect(attributeAction(element, attribute, value)).toBe(action);
  });

  test.each<[string, string, string, AttributeAction]>([
    ["a", "href", "javascript.html", "navigate"],
    ["img", "src", "assets/javascript:x.png", "load"],
  ])("keeps URLs whose scheme only contains or resembles javascript: <%s %s=%j>", (element, attribute, value, action) => {
    expect(attributeAction(element, attribute, value)).toBe(action);
  });
});

describe("isStylesheetLink", () => {
  test.each<[string, string | undefined, string | undefined, boolean, boolean]>([
    ["a stylesheet", "stylesheet", "a.css", false, true],
    ["link types in any letter case", "StyleSheet", "a.css", false, true],
    ["one of several link types", " preload\tstylesheet ", "a.css", false, true],
    ["an alternate stylesheet", "alternate stylesheet", "a.css", false, false],
    ["a disabled stylesheet", "stylesheet", "a.css", true, false],
    ["another link type", "icon", "a.ico", false, false],
    ["a link type that only contains stylesheet", "stylesheets", "a.css", false, false],
    ["no rel", undefined, "a.css", false, false],
    ["no href", "stylesheet", undefined, false, false],
    ["an empty href", "stylesheet", "", false, false],
    ["a whitespace href", "stylesheet", " \n", false, false],
  ])("%s", (_case, rel, href, disabled, expected) => {
    expect(isStylesheetLink({ rel, href, disabled })).toBe(expected);
  });
});

describe("isLocalReference", () => {
  test.each([
    "a.png",
    "../assets/a b.png?v=1#icon",
    " ./a.png ",
    "/assets/a.png",
    "assets/javascript:x.png",
    "%41.png",
  ])("treats %j as local", (value) => {
    expect(isLocalReference(value)).toBe(true);
  });

  test.each([
    "",
    " \t",
    "#icon",
    " #icon",
    "data:image/png;base64,AA",
    "blob:http://localhost/1",
    "about:blank",
    "https://example.com/a.png",
    "HTTP://example.com/a.png",
    "mailto:a@example.com",
    "//cdn.example.com/a.png",
    "\\\\cdn.example.com\\a.png",
    "ht\ttps://example.com/a.png",
  ])("treats %j as not local", (value) => {
    expect(isLocalReference(value)).toBe(false);
  });
});
