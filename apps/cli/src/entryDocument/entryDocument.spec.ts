import { parse, type DefaultTreeAdapterMap } from "parse5";
import { expect, test } from "vitest";
import type { EntryDocumentData } from "@access-design/shared/entryDocument";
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

const data: EntryDocumentData = {
  kind: "static",
  pages: [{ path: "booking" }],
  screens: [{
    path: "screens/booking/a.html",
    page: "booking",
    name: "Notes </script><script>alert(1)</script> <!-- & \u2028",
  }],
};

function dataElementText(html: string): string {
  const scripts: string[] = [];
  const visit = (node: DefaultTreeAdapterMap["node"]): void => {
    if ("tagName" in node && node.tagName === "script" && node.attrs.some((a) => a.name === "id" && a.value === "access-design-data")) {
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
  const live = { ...data, kind: "live", live: { instanceId: "a", revision: 0 }, designFolderId: "3f2a" } as const;
  expect(isGeneratedEntryDocument(createEntryDocument(template, live))).toBe(true);
  expect(isGeneratedEntryDocument(template)).toBe(false);
  expect(isGeneratedEntryDocument("<!doctype html><title>My index</title>")).toBe(false);
  expect(isGeneratedEntryDocument("")).toBe(false);
  expect(isGeneratedEntryDocument('<meta name="access-design-generated" content="something-else">')).toBe(false);
  expect(isGeneratedEntryDocument('<meta name="generator" content="static-canvas">')).toBe(false);
});

test("preserves embedded source text and prevents a static build from replacing the export", () => {
  const files = { text: { "screens/a.html": "<script>globalThis.ran = true;</script>" }, assets: {} };
  const exported = { ...data, kind: "export", embeddedFiles: files } as const;
  const html = createEntryDocument(template, exported);
  expect(JSON.parse(dataElementText(html))).toEqual(exported);
  expect(html.indexOf('<meta charset="utf-8">')).toBeLessThan(html.indexOf('type="application/json"'));
  expect(html).not.toContain("<script>globalThis.ran");
  expect(isGeneratedEntryDocument(html)).toBe(false);
});

test("keeps the existing UTF-8 declaration before the embedded data", () => {
  const charset = '<meta charset="utf-8" />';
  const source = template.replace("<head>", `<head>\n    ${charset}`);
  const exported = { ...data, kind: "export", embeddedFiles: { text: {}, assets: {} } } as const;
  const html = createEntryDocument(source, exported);
  expect(html.match(/<meta charset="utf-8"\s*\/?>/gi)).toEqual([charset]);
  expect(html.indexOf(charset)).toBeLessThan(html.indexOf('type="application/json"'));
  expect(JSON.parse(dataElementText(html))).toEqual(exported);
});

test("rejects a template without a head start tag", () => {
  expect(() => createEntryDocument("<html><body></body></html>", data)).toThrow("<head>");
});
