import { expect, test } from "vitest";
import { readCssFacts } from "./cssFacts.js";

test("keeps active imports in order and excludes namespace URLs and late imports", () => {
  const facts = readCssFacts('@layer base; @import "a.css"; @import url(b.css); @namespace svg url(urn:svg); body { background:url(image.png); } @import "ignored.css";', { context: "stylesheet" });
  expect(facts.imports.map(({ url }) => url)).toEqual(["a.css", "b.css"]);
  expect(facts.urls.map(({ url }) => url)).toEqual(["image.png"]);
});

test("distinguishes root subjects from descendants and reads image-set resources", () => {
  const facts = readCssFacts('html body { width:390px } body .child { height:99px } :root { height:800px } .image { background:image-set("a.png" 1x, url(b.png) 2x) }', { context: "stylesheet" });
  expect(facts.rootSizes.map(({ property, value }) => ({ property, value }))).toEqual([{ property: "width", value: "390px" }, { property: "height", value: "800px" }]);
  expect(facts.urls.map(({ url }) => url)).toEqual(["a.png", "b.png"]);
  expect(readCssFacts("width:20px", { context: "declarationList", onRoot: false }).rootSizes).toEqual([]);
  expect(readCssFacts("width:20px", { context: "declarationList", onRoot: true }).rootSizes).toMatchObject([{ property: "width", value: "20px" }]);
});

test("reads image references from custom properties in stylesheets and style attributes", () => {
  expect(readCssFacts(':root { --paper: url("paper.svg"); }', { context: "stylesheet" }).urls)
    .toMatchObject([{ url: "paper.svg", label: "url()" }]);
  expect(readCssFacts('--paper: url(paper.svg); background: var(--paper)', { context: "declarationList" }).urls)
    .toMatchObject([{ url: "paper.svg", label: "url()" }]);
});
