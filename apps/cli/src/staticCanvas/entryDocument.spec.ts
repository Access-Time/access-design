import { parse, type DefaultTreeAdapterMap } from "parse5";
import { expect, test } from "vitest";
import type { StaticCanvasData } from "@access-design/shared/staticCanvas";
import { createEntryDocument, isGeneratedEntryDocument } from "./entryDocument.js";

const template = `<!doctype html>
<html lang="en">
  <head>
    <title>Access Design</title>
    <script type="module">console.log("</head>");</script>
  </head>
  <body><div id="root"></div></body>
</html>
`;

const data: StaticCanvasData = {
  pages: [{ path: "booking" }],
  screens: [{
    path: "screens/booking/a.html",
    page: "booking",
    metadata: { name: "Notes </script><script>alert(1)</script> <!-- & \u2028", size: { width: 390 }, diagnostics: [] },
  }],
};

function dataElementText(html: string): string {
  const scripts: string[] = [];
  const visit = (node: DefaultTreeAdapterMap["node"]): void => {
    if ("tagName" in node && node.tagName === "script" && node.attrs.some((a) => a.name === "id" && a.value === "access-design-static-canvas")) {
      const text = node.childNodes[0];
      scripts.push(text && "value" in text ? text.value : "");
    }
    if ("childNodes" in node) node.childNodes.forEach(visit);
  };
  parse(html).childNodes.forEach(visit);
  expect(scripts).toHaveLength(1);
  return scripts[0] ?? "";
}

test("puts the data in one JSON element that survives HTML parsing", () => {
  const html = createEntryDocument(template, data);
  expect(JSON.parse(dataElementText(html))).toEqual(data);
  expect(html).not.toContain("</script><script>alert(1)");
  expect(html).toContain('<script type="module">console.log("</head>");</script>');
});

test("recognizes its own documents and not authored ones", () => {
  expect(isGeneratedEntryDocument(createEntryDocument(template, data))).toBe(true);
  expect(isGeneratedEntryDocument(template)).toBe(false);
  expect(isGeneratedEntryDocument("<!doctype html><title>My index</title>")).toBe(false);
  expect(isGeneratedEntryDocument("")).toBe(false);
  expect(isGeneratedEntryDocument('<meta name="access-design-generated" content="something-else">')).toBe(false);
  expect(isGeneratedEntryDocument('<meta name="generator" content="static-canvas">')).toBe(false);
});

test("rejects a template without a head start tag", () => {
  expect(() => createEntryDocument("<html><body></body></html>", data)).toThrow("<head>");
});
