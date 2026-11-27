/** Attribute on the element that holds one rendered screen. Screen CSS is scoped below it. */
export const screenAttribute = "data-ad-screen";

/**
 * Renderer-owned CSS shared by all screens.
 *
 * - The screen element resets every inherited property, so viewer styles do not reach the design.
 * - It is the containing block for absolute and fixed elements and clips overflow, like a viewport.
 * - `ad-html` and `ad-body` stand in for `<html>` and `<body>`. The browser's defaults for those
 *   elements are copied in the lowest-priority cascade layer, so any author rule overrides them.
 * - A real root element always starts a block formatting context, so body margins stay inside it.
 *   `display: flow-root` gives `ad-html` the same behaviour. An author `html { display: block }`
 *   would undo it; other author display values (flex, grid) also contain the margins.
 */
const baseCss = `
@layer access-design-defaults {
  [${screenAttribute}] ad-html { display: flow-root; }
  [${screenAttribute}] ad-body { display: block; margin: 8px; }
}
[${screenAttribute}] {
  all: initial;
  display: block;
  position: relative;
  width: 100%;
  height: 100%;
  overflow: clip;
  contain: layout paint;
  background-color: white;
}
`;

let installed = false;

/** Adds the shared screen CSS to the viewer document once. */
export function installScreenBaseStyles(): void {
  if (installed) return;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(baseCss);
  // First adopted sheet, so its layer is declared before any author layer.
  document.adoptedStyleSheets = [sheet, ...document.adoptedStyleSheets];
  installed = true;
}
