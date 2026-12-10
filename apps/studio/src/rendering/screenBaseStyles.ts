export const screenAttribute = "data-ad-screen";
/** Set by Studio on each element that it prepared as a screen link. */
export const studioScreenLinkAttribute = "data-ad-screen-link";
/** Set by Studio on a screen link whose target is not available. */
export const unavailableScreenLinkAttribute = "data-ad-screen-link-unavailable";
/** Set by Studio on an ancestor of the screens, such as the canvas world, to mark all screen links. */
export const showScreenLinksAttribute = "data-ad-show-screen-links";

/**
 * Renderer-owned CSS shared by all screens.
 *
 * - The screen element resets every inherited property, so Studio styles do not reach the design.
 * - It is the containing block for absolute and fixed elements and clips overflow, like a viewport.
 * - `ad-html` and `ad-body` stand in for `<html>` and `<body>`. The browser's defaults for those
 *   elements are copied in the lowest-priority cascade layer, so any author rule overrides them.
 * - A real root element always starts a block formatting context, so body margins stay inside it.
 *   `display: flow-root` gives `ad-html` the same behaviour. An author `html { display: block }`
 *   would undo it; other author display values (flex, grid) also contain the margins.
 * - Screen link rules select only Studio attributes. They are `!important` so that
 *   author rules such as `a { outline: none }` cannot hide them.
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
[${screenAttribute}] [${studioScreenLinkAttribute}] {
  cursor: pointer !important;
}
[${screenAttribute}] [${studioScreenLinkAttribute}]:is(:hover, :focus-visible) {
  outline: 2px solid #4565d8 !important;
  outline-offset: 2px !important;
}
[${showScreenLinksAttribute}] [${screenAttribute}] [${studioScreenLinkAttribute}] {
  outline: 2px solid #4565d8b3 !important;
  outline-offset: 2px !important;
  background-color: #4565d81f !important;
}
[${screenAttribute}] [${studioScreenLinkAttribute}][${unavailableScreenLinkAttribute}] {
  cursor: not-allowed !important;
}
[${screenAttribute}] [${studioScreenLinkAttribute}][${unavailableScreenLinkAttribute}]:is(:hover, :focus-visible),
[${showScreenLinksAttribute}] [${screenAttribute}] [${studioScreenLinkAttribute}][${unavailableScreenLinkAttribute}] {
  outline: 2px dashed #c2410c !important;
  outline-offset: 2px !important;
}
`;

let installed = false;

export function installScreenBaseStyles(): void {
  if (installed) return;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(baseCss);
  // First adopted sheet, so its layer is declared before any author layer.
  document.adoptedStyleSheets = [sheet, ...document.adoptedStyleSheets];
  installed = true;
}
