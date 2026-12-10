export const screenAttribute = "data-ad-screen";
/** Set by Studio on each element that it prepared as a screen link. */
export const studioScreenLinkAttribute = "data-ad-screen-link";
/** Set by Studio on a screen link whose target is not available. */
export const unavailableScreenLinkAttribute = "data-ad-screen-link-unavailable";
/**
 * Set by Studio on an ancestor of the screens, such as the canvas world, to flash all screen links.
 * Its value is "1" or "2". A changed value starts the flash again.
 */
export const flashScreenLinksAttribute = "data-ad-flash-screen-links";
/**
 * How long, in milliseconds, a flash fades the screen link marks in, pulses them like a wave
 * (full, 80%, full), and fades them out.
 */
export const screenLinkFlashDuration = 1200;
/** Keyframe offsets: the first peak, the slow dip to 80%, and the second peak before the fade out. */
const flashFirstPeak = 15;
const flashDip = 45;
const flashSecondPeak = 70;

/** The flash keyframes for one value of `flashScreenLinksAttribute`. Each value needs its own name to restart. */
function flashCss(run: string): string {
  return `
[${flashScreenLinksAttribute}="${run}"] [${screenAttribute}] [${studioScreenLinkAttribute}] {
  animation: ad-screen-link-flash-${run} ${screenLinkFlashDuration}ms ease-in-out !important;
}
@keyframes ad-screen-link-flash-${run} {
  0% {
    outline: 2px var(--ad-screen-link-flash-style) transparent;
    outline-offset: 2px;
  }
  ${flashFirstPeak}%, ${flashSecondPeak}% {
    outline: 2px var(--ad-screen-link-flash-style) var(--ad-screen-link-flash-color);
    outline-offset: 2px;
  }
  ${flashDip}% {
    outline: 2px var(--ad-screen-link-flash-style) var(--ad-screen-link-flash-dip-color);
    outline-offset: 2px;
  }
  100% {
    outline: 2px var(--ad-screen-link-flash-style) transparent;
    outline-offset: 2px;
  }
}`;
}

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
 * - The flash sets its marks in keyframes, because `!important` declarations would stop
 *   the fade. Animated values still override normal author rules. During the flash, the
 *   flash animation replaces any author animation of a screen link. The flash animates only
 *   the outline: an animated background would replace the author background, so a dark
 *   button would turn see-through during the flash. With reduced motion, `step-end` shows
 *   the marks and then removes them with no fade.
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
  --ad-screen-link-flash-style: solid !important;
  --ad-screen-link-flash-color: rgb(69 101 216) !important;
  --ad-screen-link-flash-dip-color: rgb(69 101 216 / 0.8) !important;
}
[${screenAttribute}] [${studioScreenLinkAttribute}]:is(:hover, :focus-visible) {
  outline: 2px solid #4565d8 !important;
  outline-offset: 2px !important;
}
[${screenAttribute}] [${studioScreenLinkAttribute}][${unavailableScreenLinkAttribute}] {
  cursor: not-allowed !important;
  --ad-screen-link-flash-style: dashed !important;
  --ad-screen-link-flash-color: rgb(194 65 12) !important;
  --ad-screen-link-flash-dip-color: rgb(194 65 12 / 0.8) !important;
}
[${screenAttribute}] [${studioScreenLinkAttribute}][${unavailableScreenLinkAttribute}]:is(:hover, :focus-visible) {
  outline: 2px dashed #c2410c !important;
  outline-offset: 2px !important;
}
${flashCss("1")}
${flashCss("2")}
@media (prefers-reduced-motion: reduce) {
  [${flashScreenLinksAttribute}] [${screenAttribute}] [${studioScreenLinkAttribute}] {
    animation-timing-function: step-end !important;
  }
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
