export interface WorldTransform {
  show(transform: string): void;
  /** While true, the world gets its own compositor layer, so a moving view does not paint its screens again. */
  setMoving(moving: boolean): void;
  stop(): void;
}

/** Selects the canvas world from the stylesheet rule that holds its transform. */
const worldAttribute = "data-ad-world";
let nextWorld = 0;

/**
 * Shows the pan and zoom transform on the canvas world. A change of view changes none
 * of its attributes. Screens are inside the world, and a design rule such as
 * `[style*="…"] span` would make the browser check the whole canvas again on
 * every change of an ancestor's `style` attribute. So the transform and the
 * compositing hint are declarations in a rule of a constructed stylesheet,
 * which selects the world by an attribute that is set once.
 *
 * The transform is not a Web Animations effect: a transform animation gives the
 * world its own compositor layer at rest, and the panel and toolbar that overlap
 * it then lose subpixel text anti-aliasing on Linux and Windows. The compositing
 * hint is set only while the view moves, so the world is painted again at the
 * final zoom when it stops.
 */
export function showWorldTransform(world: HTMLElement, transform: string): WorldTransform {
  const id = String((nextWorld += 1));
  world.setAttribute(worldAttribute, id);
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`[${worldAttribute}="${id}"] {}`);
  const rule = sheet.cssRules[0];
  if (!(rule instanceof CSSStyleRule)) throw new Error("The browser did not parse the canvas world rule.");
  rule.style.setProperty("transform", transform);
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];
  let shown = transform;

  return {
    show(next) {
      if (next === shown) return;
      shown = next;
      rule.style.setProperty("transform", next);
    },
    setMoving(moving) {
      if (moving) rule.style.setProperty("will-change", "transform");
      else rule.style.removeProperty("will-change");
    },
    stop() {
      document.adoptedStyleSheets = document.adoptedStyleSheets.filter((adopted) => adopted !== sheet);
      world.removeAttribute(worldAttribute);
    },
  };
}
