import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test as base } from "vitest";
import { embedDesignFiles } from "./embedDesignFiles.js";

const test = base.extend<{ root: string; design: string }>({
  root: async ({}, use) => {
    const root = await mkdtemp(path.join(tmpdir(), "access-design-export-"));
    try {
      await use(root);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
  design: async ({ root }, use) => {
    const design = path.join(root, ".design");
    for (const folder of ["screens", "shared", "images"]) await mkdir(path.join(design, folder), { recursive: true });
    await use(design);
  },
});

const screenPath = "screens/choose #.html";

test("embeds selected HTML, recursive stylesheets, and their assets once", async ({ design }) => {
  const home = `<!doctype html><link rel="stylesheet" href="../shared/theme.css?v=1">
  <style>body { background: url("../images/mark%20%23.svg"); }</style>
  <img srcset="../images/mark%20%23.svg 1x, ../images/mark%20%23.svg 2x">
  <span style="background: url(../images/texture.png)"></span>
  <script src="../ignored.js"></script><a href="missing.html">Link</a>`;
  const theme = '@import "nested.css";';
  const nested = '@import url("theme.css"); div { background: image-set("../images/texture.png" 1x); }';
  const files = {
    [screenPath]: home,
    "screens/other.html": '<img src="missing.png">',
    "shared/theme.css": theme,
    "shared/nested.css": nested,
    "images/mark #.svg": "<svg/>",
    "images/texture.png": "image",
    "unused.txt": "decoy",
  };
  for (const [name, source] of Object.entries(files)) await writeFile(path.join(design, name), source);
  expect(await embedDesignFiles(design, [screenPath])).toEqual({
    text: { [screenPath]: home, "shared/theme.css": theme, "shared/nested.css": nested },
    assets: { "images/mark #.svg": "data:image/svg+xml;base64,PHN2Zy8+", "images/texture.png": "data:image/png;base64,aW1hZ2U=" },
  });
});

test.for([
  ["missing.png", "does not exist"],
  ["https://example.com/mark.png", "is external"],
  ["\u0001https://example.com/mark.png", "is external"],
  ["../../outside.png", "resolves outside the design folder"],
  ["../images/outside.png", "a link to a file outside the design folder"],
])("reports an asset that cannot be embedded (%s)", async ([reference, message], { root, design }) => {
  await writeFile(path.join(root, "outside.png"), "outside");
  await symlink(path.join(root, "outside.png"), path.join(design, "images/outside.png"));
  await writeFile(path.join(design, screenPath), `<img src="${reference}">`);
  await expect(embedDesignFiles(design, [screenPath])).rejects.toThrow(message);
});

test("rejects an empty screen before producing an artifact", async ({ design }) => {
  await writeFile(path.join(design, screenPath), " ");
  await expect(embedDesignFiles(design, [screenPath])).rejects.toThrow("is empty");
});

test("asks for an inline symbol when a screen uses an external SVG sprite", async ({ design }) => {
  await writeFile(path.join(design, screenPath), '<svg><use href="../images/mark.svg#logo"></use></svg>');
  await expect(embedDesignFiles(design, [screenPath])).rejects.toThrow("Inline the SVG symbol");
});

test("keeps a reference to an SVG symbol in the same screen", async ({ design }) => {
  const html = '<svg><defs><symbol id="logo"><rect width="5" height="5"/></symbol></defs><use href="#logo"></use></svg>';
  await writeFile(path.join(design, screenPath), html);
  expect(await embedDesignFiles(design, [screenPath])).toEqual({ text: { [screenPath]: html }, assets: {} });
});
