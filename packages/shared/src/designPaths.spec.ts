import { expect, test } from "vitest";
import { classifyReference, decodeDesignPath, resolveDesignPath, type DecodedDesignPath, type DesignPathResolution, type ReferenceKind } from "./designPaths.js";

const from = "screens/booking/start.html";
const path = (value: string): DecodedDesignPath => ({ kind: "path", path: value });

test.each<[string, string, DesignPathResolution]>([
  ["a file in the same folder", "confirm.html", path("screens/booking/confirm.html")],
  ["a current-folder segment", "./confirm.html", path("screens/booking/confirm.html")],
  ["a parent folder", "../home.html", path("screens/home.html")],
  ["a child folder", "mobile/start.html", path("screens/booking/mobile/start.html")],
  ["dot segments inside the path", "mobile/../confirm.html", path("screens/booking/confirm.html")],
  ["encoded dot segments", "%2e%2e/%2E/home.html", path("screens/home.html")],
  ["mixed encoded dot segments", ".%2E/home.html", path("screens/home.html")],
  ["an encoded dot in a name", "confirm%2ehtml", path("screens/booking/confirm.html")],
  ["a name of two dots and more", "..x.html", path("screens/booking/..x.html")],
  ["a trailing parent segment names a folder", "..", path("screens/")],
  ["a trailing current segment names a folder", ".", path("screens/booking/")],
  ["a trailing slash names a folder", "mobile/", path("screens/booking/mobile/")],
  ["climbing to the design folder itself", "../../", path("")],
  ["a file at the top of the design folder", "../../styles/app.css", path("styles/app.css")],
  ["backslashes as separators", "..\\shared\\app.css", path("screens/shared/app.css")],
  ["tabs and newlines inside the value", "con\tfirm\n.ht\rml", path("screens/booking/confirm.html")],
  ["surrounding whitespace and control characters", " \u0001 confirm.html\n\f", path("screens/booking/confirm.html")],
  ["percent-encoded names", "../my%20plans/caf%C3%A9.html", path("screens/my plans/café.html")],
  ["raw spaces and Unicode", "../my plans/café.html", path("screens/my plans/café.html")],
  ["an encoded percent sign stays one character", "100%25.html", path("screens/booking/100%.html")],
  ["a query", "confirm.html?step=2", path("screens/booking/confirm.html")],
  ["a fragment", "confirm.html#summary", path("screens/booking/confirm.html")],
  ["a query and a fragment", "confirm.html?a=/../#b/../", path("screens/booking/confirm.html")],
  ["only a query names the file itself", "?v=2", path(from)],
  ["an empty value", "", { kind: "empty" }],
  ["only whitespace", " \t\n ", { kind: "empty" }],
  ["only a fragment", "#top", { kind: "fragment" }],
  ["only a fragment after whitespace", "  #top", { kind: "fragment" }],
  ["a web URL", "https://example.com/screens/home.html", { kind: "external" }],
  ["a data URL", "data:image/png;base64,AA", { kind: "external" }],
  ["a mailto URL", "mailto:team@example.com", { kind: "external" }],
  ["a scheme in another letter case", "JavaScript:void(0)", { kind: "external" }],
  ["a scheme after a newline", "\nhttps://example.com", { kind: "external" }],
  ["a host", "//cdn.example.com/home.html", { kind: "external" }],
  ["a host with backslashes", "\\\\server/home.html", { kind: "external" }],
  ["a host with mixed slashes", "/\\server/home.html", { kind: "external" }],
  ["a leading slash", "/screens/home.html", { kind: "absolute-path" }],
  ["a leading backslash", "\\screens\\home.html", { kind: "absolute-path" }],
  ["a leading slash after whitespace", " /screens/home.html", { kind: "absolute-path" }],
  ["climbing out of the design folder", "../../../outside.html", { kind: "outside" }],
  ["climbing far out of the design folder", "../../../../../../etc/passwd", { kind: "outside" }],
  ["climbing out with encoded dots", "%2e%2e/%2e%2e/%2e%2e/outside.html", { kind: "outside" }],
  ["climbing out with backslashes", "..\\..\\..\\outside.html", { kind: "outside" }],
  ["climbing out and back in by a folder name", "../../../a/screens/home.html", { kind: "outside" }],
  ["climbing out and back in by the other folder name", "../../../b/screens/home.html", { kind: "outside" }],
  ["an encoded slash", "mobile%2Fstart.html", { kind: "invalid", reason: "encoded-separator" }],
  ["an encoded slash in lower case", "mobile%2fstart.html", { kind: "invalid", reason: "encoded-separator" }],
  ["an encoded backslash as a character of one name", "mobile%5Cstart.html", path("screens/booking/mobile\\start.html")],
  ["an encoded slash that would climb out", "..%2F..%2F..%2Foutside.html", { kind: "invalid", reason: "encoded-separator" }],
  ["invalid percent-encoding", "%ZZ.html", { kind: "invalid", reason: "percent-encoding" }],
  ["percent-encoding that is not UTF-8", "caf%E9.html", { kind: "invalid", reason: "percent-encoding" }],
  ["a lone percent sign", "100%.html", { kind: "invalid", reason: "percent-encoding" }],
])("resolves %s", (_name, reference, expected) => {
  expect(resolveDesignPath(from, reference)).toStrictEqual(expected);
});

test("resolves from a file whose path has spaces, Unicode, and URL characters", () => {
  expect(resolveDesignPath("screens/my plans/café #1?.html", "next.html")).toStrictEqual(path("screens/my plans/next.html"));
  expect(resolveDesignPath("screens/100%/a.html", "?v=1")).toStrictEqual(path("screens/100%/a.html"));
  expect(resolveDesignPath("index.html", "..")).toStrictEqual({ kind: "outside" });
  expect(resolveDesignPath("index.html", "styles/app.css")).toStrictEqual(path("styles/app.css"));
});

test.each<[string, DecodedDesignPath]>([
  ["screens/caf%C3%A9.html", path("screens/café.html")],
  ["screens/a%20%23%3F.html", path("screens/a #?.html")],
  ["screens/", path("screens/")],
  ["", path("")],
  ["a//b.css", path("a//b.css")],
  ["%00.css", path("\0.css")],
  ["mobile%2Fstart.html", { kind: "invalid", reason: "encoded-separator" }],
  ["mobile%5cstart.html", path("mobile\\start.html")],
  ["%2e%2e%2foutside.bin", { kind: "invalid", reason: "encoded-separator" }],
  ["%ZZ", { kind: "invalid", reason: "percent-encoding" }],
])("decodes the URL path %j one name at a time", (encoded, expected) => {
  expect(decodeDesignPath(encoded)).toStrictEqual(expected);
});

test.each<[string, ReferenceKind]>([
  ["", "empty"],
  [" \t\n", "empty"],
  ["#top", "fragment"],
  ["https://cdn.test/a.png", "external"],
  ["\u0001https://cdn.test/a.png", "external"],
  ["data:image/png;base64,AA", "external"],
  ["//cdn.test/a.png", "external"],
  ["\\\\cdn.test\\a.png", "external"],
  ["\u0001/x.png", "absolute-path"],
  ["/x.png", "absolute-path"],
  ["\u0001x.png\u001f", "relative"],
  ["ht\ttps://cdn.test/a.png", "external"],
  ["x.png", "relative"],
])("classifies %j as %s, ignoring control characters as the URL parser does", (reference, kind) => {
  expect(classifyReference(reference).kind).toBe(kind);
});
