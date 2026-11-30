import { expect, test } from "vitest";
import { inlineEntryDocument } from "./inlineEntryDocument";

const page = `<!doctype html>
<html lang="en">
  <head>
    <title>Access Design</title>
    <script type="module" crossorigin src="./assets/index-1.js"></script>
    <link rel="stylesheet" crossorigin href="./assets/index-2.css">
  </head>
  <body><div id="root"></div></body>
</html>
`;

const files = new Map([
  ["assets/index-1.js", "console.log(1 < 2);"],
  ["assets/index-2.css", "body { margin: 0; }"],
]);

test("puts the module script and the stylesheet into the document", () => {
  const html = inlineEntryDocument(page, files, "Notices for React (MIT).");
  expect(html).toBe(`<!doctype html>
<html lang="en">
  <head>
    <title>Access Design</title>
    <script type="module">/*! Notices for React (MIT). */
console.log(1 < 2);</script>
    <style>body { margin: 0; }</style>
  </head>
  <body><div id="root"></div></body>
</html>
`);
});

test("rejects a referenced file that the bundle does not contain", () => {
  expect(() => inlineEntryDocument(page, new Map([["assets/index-1.js", ""]]), "")).toThrow("assets/index-2.css");
});

test("rejects other references to local files, which a static entry document cannot carry", () => {
  const withIcon = page.replace("</head>", `<link rel="icon" href="./assets/icon.svg"></head>`);
  expect(() => inlineEntryDocument(withIcon, files, "")).toThrow("./assets/icon.svg");
});

test.each([
  ["a script end tag in the script", "assets/index-1.js", "const end = '</SCRIPT>';"],
  ["a comment opener in the script", "assets/index-1.js", "const open = '<!--';"],
  ["a style end tag in the stylesheet", "assets/index-2.css", "a::after { content: '</style>'; }"],
])("rejects %s, which would end the element early", (_name, file, text) => {
  expect(() => inlineEntryDocument(page, new Map([...files, [file, text]]), "")).toThrow(file);
});

test("rejects notices that would end their comment early", () => {
  expect(() => inlineEntryDocument(page, files, "a */ b")).toThrow("notices");
});
