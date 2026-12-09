/** Below this zoom, the motion of screen animations is too small to review. */
export const pauseAnimationsBelowZoom = 0.25;

export interface PauseChange {
  paused: boolean;
  /** True only when the zoom crosses the threshold. */
  changed: boolean;
}

export function pauseChange(paused: boolean, zoom: number): PauseChange {
  const next = zoom < pauseAnimationsBelowZoom;
  return { paused: next, changed: next !== paused };
}

export interface WorldAnimationPause {
  show(zoom: number): void;
  stop(): void;
}

/** Selects the canvas world from the stylesheet rule that pauses its animations. */
const worldAttribute = "data-ad-animation-world";
let nextWorld = 0;

/**
 * Pauses the CSS animations in the canvas world while the zoom is below
 * `pauseAnimationsBelowZoom`. At that size, looping animations in the screens
 * give the reviewer no information, but each frame still costs a style
 * recalculation and often a layout.
 *
 * The pause is one `animation-play-state: paused !important` rule in a
 * constructed stylesheet, which selects the world by an attribute that is set
 * once. This mechanism was chosen because:
 * - The rule also pauses animations that start later, after a live update or
 *   when an off-screen screen renders, with no listeners.
 * - A paused CSS animation keeps its current frame and continues from it.
 * - The browser restyles the canvas only when the zoom crosses the threshold,
 *   not on each pan or zoom step.
 * A class or attribute on an ancestor of the screens would make design
 * selectors check the whole canvas again (#23). Web Animations `pause()` with
 * an `animationstart` listener gives the same result with more code.
 *
 * A screen rule that sets `animation-play-state` with `!important` and a
 * higher specificity, or in a cascade layer, still wins. This is accepted.
 */
export function pauseWorldAnimations(world: HTMLElement, zoom: number): WorldAnimationPause {
  const id = String((nextWorld += 1));
  world.setAttribute(worldAttribute, id);
  const selector = `[${worldAttribute}="${id}"]`;
  const pauseRule = `${selector} *, ${selector} *::before, ${selector} *::after { animation-play-state: paused !important; }`;
  const sheet = new CSSStyleSheet();
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  let paused = false;

  const show = (next: number): void => {
    const change = pauseChange(paused, next);
    if (!change.changed) return;
    paused = change.paused;
    if (paused) sheet.insertRule(pauseRule);
    else sheet.deleteRule(0);
  };
  show(zoom);

  return {
    show,
    stop() {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((adopted) => adopted !== sheet);
      world.removeAttribute(worldAttribute);
    },
  };
}
