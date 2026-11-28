import { expect, test } from "vitest";
import { readScreenDocument, srcsetUrls } from "./screenDocument.js";

test("reads head metadata, active stylesheet links, and source locations", () => {
  const document = readScreenDocument(`<!doctype html><title>A &amp; B</title>
<meta name="access-design-width" content="390">
<link rel="stylesheet" href="active.css"><link rel="alternate stylesheet" href="alternate.css">
<link rel="stylesheet" disabled href="disabled.css"><style>body { width: 390px }</style>`);
  expect(document.head.title).toBe("A & B");
  expect(document.head.meta).toEqual([{ name: "access-design-width", content: "390", position: { line: 2, column: 1 } }]);
  expect(document.stylesheetLinks.map(({ url }) => url)).toEqual(["active.css"]);
  expect(document.embeddedCss[0]).toMatchObject({ kind: "style element", text: "body { width: 390px }" });
  expect(document.quirksMode).toBe(false);
  expect(readScreenDocument("<p>Missing doctype</p>").quirksMode).toBe(true);
});

test("collects rendered resources and root style attributes but ignores removed content", () => {
  const document = readScreenDocument(`<body style="width:390px"><img src="a.png" srcset="data:image/png;base64,AAAA 1x, b.png 2x">
<script src="ignored.js"></script><template><img src="hidden.png"></template>
<svg><use href="icons.svg#mark"></use></svg></body>`);
  expect(document.references.map(({ url }) => url)).toEqual(["a.png", "data:image/png;base64,AAAA", "b.png", "icons.svg#mark"]);
  expect(document.embeddedCss).toContainEqual(expect.objectContaining({ kind: "style attribute", element: "body", text: "width:390px" }));
  expect(srcsetUrls("a,b.png 1x, c.png, d.png 2x")).toEqual(["a,b.png", "c.png", "d.png"]);
});
