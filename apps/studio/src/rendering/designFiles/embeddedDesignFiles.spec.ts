import fixtureFont from "../../../../../skills/access-design/example/.design/shared/fonts/pacifico-latin-400-normal.woff2?inline";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { serveDesignFiles } from "../../test/designFiles";
import { prepareScreen } from "../prepareScreen";
import { embeddedDesignFiles } from "./embeddedDesignFiles";

const mountedScreens: { remove(): void }[] = [];
beforeEach(() => { vi.spyOn(console, "warn").mockImplementation(() => {}); });
afterEach(() => {
  for (const mounted of mountedScreens.splice(0)) mounted.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const path = "screens/home.html";
const image = "data:image/svg+xml;base64,PHN2Zy8+";

function mount(prepared: Awaited<ReturnType<typeof prepareScreen>>): HTMLElement {
  const host = document.createElement("div");
  document.body.append(host);
  mountedScreens.push(prepared.mount(host));
  return host;
}

function find(root: ParentNode, selector: string): Element {
  const element = root.querySelector(selector);
  if (!element) throw new Error(`The test screen has no ${selector}.`);
  return element;
}

test("loads embedded screen HTML, stylesheets, and images without fetching design files", async () => {
  const served = serveDesignFiles({});
  const prepared = await prepareScreen(path, embeddedDesignFiles({
    text: {
      [path]: '<link rel="stylesheet" href="../theme.css"><p>Home</p><img src="../mark.svg?v=1#logo">',
      "theme.css": '@import "tokens.css"; p { color: var(--color); }',
      "tokens.css": ":root { --color: rgb(10, 20, 30); }",
    },
    assets: { "mark.svg": image },
  }));
  const host = mount(prepared);
  expect(getComputedStyle(find(host, "p")).color).toBe("rgb(10, 20, 30)");
  expect(find(host, "img").getAttribute("src")).toBe(`${image}#logo`);
  expect(served.requested()).toEqual([]);
});

test("reads a stylesheet that a data URL imports", async () => {
  const imported = `data:text/css;base64,${btoa("p { color: rgb(1, 2, 3); }")}`;
  const prepared = await prepareScreen(path, embeddedDesignFiles({ text: { [path]: `<style>@import url("${imported}");</style><p>Home</p>` }, assets: {} }));
  expect(getComputedStyle(find(mount(prepared), "p")).color).toBe("rgb(1, 2, 3)");
});

test("reports a screen whose source is missing from the exported files", async () => {
  await expect(prepareScreen(path, embeddedDesignFiles({ text: {}, assets: {} })))
    .rejects.toThrow("The export does not contain screens/home.html.");
});

test("registers embedded fonts without a URL request", async () => {
  const family = "EmbeddedScreenFont";
  const prepared = await prepareScreen(path, embeddedDesignFiles({
    text: { [path]: `<style>@font-face { font-family: ${family}; src: url("../brand.woff2"); }</style><p>Home</p>` },
    assets: { "brand.woff2": fixtureFont },
  }));
  mount(prepared);
  expect([...document.fonts].filter((font) => font.family === family)).toEqual([expect.objectContaining({ status: "loaded" })]);
});
