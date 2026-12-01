export interface WorldTransform {
  show(transform: string): void;
  /** While true, the world gets its own compositor layer, so a moving view does not paint its screens again. */
  setMoving(moving: boolean): void;
  stop(): void;
}

const worldAttribute = "data-ad-world";
let nextWorld = 0;

/**
 * Shows the pan and zoom transform on the canvas world. A change of view changes none
 * of its attributes. Screens are inside the world, and a design rule such as
 * `[style*="…"] span` would make the browser check the whole canvas again on
 * every change of an ancestor's `style` attribute. A Web Animations effect
 * that holds the transform changes no attribute.
 *
 * The compositing hint is a rule in a constructed stylesheet for the same
 * reason. It is set only while the view moves, so the world is painted again
 * at the final zoom when it stops.
 */
export function showWorldTransform(world: HTMLElement, transform: string): WorldTransform {
  const animation = world.animate([{ transform }], { duration: 0, fill: "forwards" });
  animation.persist();
  const effect = animation.effect;
  if (!(effect instanceof KeyframeEffect)) throw new Error("The browser did not create a keyframe effect for the canvas world.");
  let shown = transform;

  const id = String((nextWorld += 1));
  world.setAttribute(worldAttribute, id);
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`[${worldAttribute}="${id}"] {}`);
  const rule = sheet.cssRules[0];
  if (!(rule instanceof CSSStyleRule)) throw new Error("The browser did not parse the canvas world rule.");
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

  return {
    show(next) {
      if (next === shown) return;
      shown = next;
      effect.setKeyframes([{ transform: next }]);
    },
    setMoving(moving) {
      if (moving) rule.style.setProperty("will-change", "transform");
      else rule.style.removeProperty("will-change");
    },
    stop() {
      animation.cancel();
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((adopted) => adopted !== sheet);
      world.removeAttribute(worldAttribute);
    },
  };
}
