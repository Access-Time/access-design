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
/** How long, in milliseconds, a flash rises, pulses like a wave (full, 80%, full), and falls. */
export const screenLinkFlashDuration = 1600;
/** The parts of the flash, as progress from 0 to 1: the rise ends and the fall starts here. */
const flashRiseEnd = 0.3;
const flashFallStart = 0.6;
/** The lowest strength of the wave between the two full-strength peaks. */
const flashWaveLow = 0.8;
/** How many equal steps the keyframes sample. Enough steps make linear timing follow the curve smoothly. */
const flashSteps = 40;

const smoothStep = (x: number): number => (1 - Math.cos(Math.PI * x)) / 2;
/** A thin outline looks strong at low alpha, so the fades stay faint longer to look gradual. */
const fade = (x: number): number => smoothStep(x) ** 2;

/**
 * The strength of the flash marks, from 0 to 1, at `progress` from 0 to 1. It is one smooth
 * curve: a gentle rise to full strength, a slow wave down to 80% and back, and a gentle fall.
 * The speed never jumps, because each part meets the next where both are level.
 */
export function screenLinkFlashStrength(progress: number): number {
  const t = Math.min(Math.max(progress, 0), 1);
  if (t <= flashRiseEnd) return fade(t / flashRiseEnd);
  if (t >= flashFallStart) return fade((1 - t) / (1 - flashFallStart));
  const wave = Math.sin((Math.PI * (t - flashRiseEnd)) / (flashFallStart - flashRiseEnd));
  return 1 - (1 - flashWaveLow) * wave * wave;
}

const flashOutline = (alpha: number): string =>
  `outline: 2px var(--ad-screen-link-flash-style) rgb(var(--ad-screen-link-flash-rgb) / ${alpha}); outline-offset: 2px;`;

/** The flash keyframes for one value of `flashScreenLinksAttribute`. Each value needs its own name to restart. */
function flashCss(run: string): string {
  const frames = Array.from({ length: flashSteps + 1 }, (_, step) => {
    const progress = step / flashSteps;
    const alpha = Math.round(screenLinkFlashStrength(progress) * 1000) / 1000;
    return `  ${Math.round(progress * 10000) / 100}% { ${flashOutline(alpha)} }`;
  });
  return `
[${flashScreenLinksAttribute}="${run}"] [${screenAttribute}] [${studioScreenLinkAttribute}] {
  animation: ad-screen-link-flash-${run} ${screenLinkFlashDuration}ms linear !important;
}
@keyframes ad-screen-link-flash-${run} {
${frames.join("\n")}
}
@keyframes ad-screen-link-flash-steady-${run} {
  0%, 100% { ${flashOutline(1)} }
}
@media (prefers-reduced-motion: reduce) {
  [${flashScreenLinksAttribute}="${run}"] [${screenAttribute}] [${studioScreenLinkAttribute}] {
    animation-name: ad-screen-link-flash-steady-${run} !important;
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
 *   button would turn see-through during the flash. With reduced motion, a steady animation
 *   shows the marks at full strength for the same time and then removes them with no fade.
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
  --ad-screen-link-flash-rgb: 69 101 216 !important;
}
[${screenAttribute}] [${studioScreenLinkAttribute}]:is(:hover, :focus-visible) {
  outline: 2px solid #4565d8 !important;
  outline-offset: 2px !important;
}
[${screenAttribute}] [${studioScreenLinkAttribute}][${unavailableScreenLinkAttribute}] {
  cursor: not-allowed !important;
  --ad-screen-link-flash-style: dashed !important;
  --ad-screen-link-flash-rgb: 194 65 12 !important;
}
[${screenAttribute}] [${studioScreenLinkAttribute}][${unavailableScreenLinkAttribute}]:is(:hover, :focus-visible) {
  outline: 2px dashed #c2410c !important;
  outline-offset: 2px !important;
}
${flashCss("1")}
${flashCss("2")}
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
