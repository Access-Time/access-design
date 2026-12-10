import type { ScreenLinkTarget } from "../../rendering";
import { keyboardMovement } from "./canvasModel";
import { wheelZoomStep } from "./view";

interface CanvasActions {
  panBy(dx: number, dy: number): void;
  zoomBy(factor: number): void;
}

interface ScreenLinkActions {
  /** The screen link that holds the event target, if any. */
  screenLinkAt(target: unknown): ScreenLinkTarget | undefined;
  followScreenLink(link: ScreenLinkTarget): void;
}

export function canvasWheel(event: Pick<WheelEvent, "preventDefault" | "ctrlKey" | "metaKey" | "deltaX" | "deltaY">, actions: CanvasActions): void {
  event.preventDefault();
  if (event.ctrlKey || event.metaKey) actions.zoomBy(event.deltaY < 0 ? wheelZoomStep : 1 / wheelZoomStep);
  else actions.panBy(-event.deltaX, -event.deltaY);
}

/**
 * Enter follows a focused screen link. Cancelling the key stops a button or an
 * `<a href>` from also making a click, which would follow the link again.
 * Arrow keys pan only while the canvas itself has focus.
 */
export function canvasKey(
  event: { target: unknown; currentTarget: unknown; key: string; preventDefault(): void },
  actions: CanvasActions & ScreenLinkActions,
): void {
  if (event.key === "Enter") {
    const link = actions.screenLinkAt(event.target);
    if (link) {
      event.preventDefault();
      actions.followScreenLink(link);
    }
    return;
  }
  if (event.target !== event.currentTarget) return;
  const movement = keyboardMovement(event.key);
  if (movement) {
    event.preventDefault();
    actions.panBy(movement[0], movement[1]);
  }
}

/**
 * A click without pointer movement follows a screen link. A click that misses
 * every screen link, in a screen or on the empty canvas, flashes all screen
 * links. A drag pans and makes no click on the link; the browser can still send
 * a click to the canvas after a drag, so `moved` stops it from flashing.
 */
export function canvasClick(
  event: { target: unknown; detail: number; moved: boolean },
  actions: ScreenLinkActions & { flashScreenLinks(): void },
): void {
  // A click without a pointer (Space on a button, assistive technology, `element.click()`)
  // has `detail` 0 and never ends a drag, so an earlier drag must not stop it.
  if (event.detail > 0 && event.moved) return;
  const link = actions.screenLinkAt(event.target);
  if (link) actions.followScreenLink(link);
  else actions.flashScreenLinks();
}

/** A press clears the focus, except on a screen link, where the click decides what is focused. */
export function canvasPress(event: { target: unknown }, actions: Pick<ScreenLinkActions, "screenLinkAt"> & { clearFocus(): void }): void {
  if (!actions.screenLinkAt(event.target)) actions.clearFocus();
}
