import { flashScreenLinksAttribute, screenLinkFlashDuration } from "../../rendering";

export interface ScreenLinkFlash {
  /** Marks all screen links in the world, or starts the marks again. */
  flash(): void;
  stop(): void;
}

/**
 * Flashes the screen links below `world`. The screen base styles show the
 * marks and fade them out while `flashScreenLinksAttribute` is set. Each flash
 * sets another value, so the CSS animation starts again on a new click. The
 * attribute is removed when the animation ends.
 */
export function createScreenLinkFlash(world: Pick<Element, "setAttribute" | "removeAttribute">): ScreenLinkFlash {
  let run = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const end = (): void => {
    clearTimeout(timer);
    timer = undefined;
    world.removeAttribute(flashScreenLinksAttribute);
  };

  return {
    flash() {
      clearTimeout(timer);
      run = run === 1 ? 2 : 1;
      world.setAttribute(flashScreenLinksAttribute, String(run));
      timer = setTimeout(end, screenLinkFlashDuration);
    },
    stop: end,
  };
}
