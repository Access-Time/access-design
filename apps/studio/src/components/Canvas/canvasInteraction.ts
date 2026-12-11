import { screenLinkAt, type ScreenLink } from "../../rendering";
import { keyboardMovement } from "./canvasModel";
import { wheelZoomStep } from "./view";

/** What the canvas does in answer to one event. */
export type CanvasIntent =
  | { kind: "pan"; dx: number; dy: number }
  | { kind: "zoom"; factor: number }
  | { kind: "clearFocus" }
  | { kind: "follow"; link: ScreenLink }
  | { kind: "flash" };

/** The parts of a pointer event that the canvas reads. A DOM or React pointer event fits. */
export interface CanvasPointerEvent {
  button: number;
  isPrimary: boolean;
  pointerId: number;
  clientX: number;
  clientY: number;
  target: unknown;
  /** The canvas element, which captures the pointer during a drag. */
  currentTarget: EventTarget | null;
}

/** A DOM or React click event fits. `detail` is 0 for a click without a pointer. */
export interface CanvasClickEvent {
  target: unknown;
  detail: number;
}

export interface CanvasKeyEvent {
  target: unknown;
  currentTarget: unknown;
  key: string;
  preventDefault(): void;
}

export interface CanvasWheelEvent {
  ctrlKey: boolean;
  metaKey: boolean;
  deltaX: number;
  deltaY: number;
  preventDefault(): void;
}

/**
 * The canvas gestures: drag to pan, wheel to pan or zoom, click or Enter to follow
 * a screen link, and click elsewhere to flash all screen links. Give it the
 * events of the canvas element as they arrive. Each method returns what the
 * canvas does, or `undefined` for nothing.
 */
export interface CanvasInteraction {
  pointerDown(event: CanvasPointerEvent): CanvasIntent | undefined;
  pointerMove(event: CanvasPointerEvent): CanvasIntent | undefined;
  /** For `pointerup` and `pointercancel`. */
  pointerEnd(event: Pick<CanvasPointerEvent, "pointerId">): CanvasIntent | undefined;
  click(event: CanvasClickEvent): CanvasIntent | undefined;
  key(event: CanvasKeyEvent): CanvasIntent | undefined;
  wheel(event: CanvasWheelEvent): CanvasIntent;
}

/** A press must move this far, in viewport pixels, before the canvas captures the pointer. */
const captureDistance = 3;

interface Drag {
  pointerId: number;
  startX: number;
  startY: number;
  lastX: number;
  lastY: number;
  captured: boolean;
}

/**
 * The primary button pans when it drags on the background or on a screen body.
 * Screens never move.
 *
 * The drag reads pointer events only. Screen previews cancel the default action
 * of `mousedown`, so the drag must not depend on `defaultPrevented`. It also
 * does not cancel anything itself: a press without movement stays an ordinary
 * click on the element under the pointer, so feedback tools still receive the
 * real internal target. The pointer is captured only after the press moves, so
 * a drag that leaves the canvas continues to pan.
 *
 * The browser can still send a click after a drag, to the link or to the canvas.
 * That click neither follows a link nor flashes. The drag stays known after the
 * release, because the click comes after `pointerup`, until the next press.
 */
export function createCanvasInteraction(): CanvasInteraction {
  let drag: Drag | undefined;
  let moved = false;

  return {
    pointerDown(event) {
      if (event.button !== 0 || !event.isPrimary) return undefined;
      const { pointerId, clientX: x, clientY: y } = event;
      drag = { pointerId, startX: x, startY: y, lastX: x, lastY: y, captured: false };
      moved = false;
      // A press on a screen link leaves the focus to the click that follows the link.
      return screenLinkAt(event.target) ? undefined : { kind: "clearFocus" };
    },

    pointerMove(event) {
      const current = drag;
      if (!current || current.pointerId !== event.pointerId) return undefined;
      const travelled = Math.abs(event.clientX - current.startX) + Math.abs(event.clientY - current.startY);
      if (!current.captured && travelled > captureDistance) {
        current.captured = true;
        moved = true;
        if (event.currentTarget instanceof Element) event.currentTarget.setPointerCapture(event.pointerId);
      }
      const intent: CanvasIntent = { kind: "pan", dx: event.clientX - current.lastX, dy: event.clientY - current.lastY };
      current.lastX = event.clientX;
      current.lastY = event.clientY;
      return intent;
    },

    pointerEnd(event) {
      if (drag?.pointerId === event.pointerId) drag = undefined;
      return undefined;
    },

    click(event) {
      // A click without a pointer (Space on a button, assistive technology, `element.click()`)
      // has `detail` 0 and never ends a drag, so an earlier drag must not stop it.
      if (event.detail > 0 && moved) return undefined;
      const link = screenLinkAt(event.target);
      return link ? { kind: "follow", link } : { kind: "flash" };
    },

    // Enter follows a focused screen link. Cancelling the key stops a button or an
    // `<a href>` from also making a click, which would follow the link again.
    // Arrow keys pan only while the canvas itself has focus.
    key(event) {
      if (event.key === "Enter") {
        const link = screenLinkAt(event.target);
        if (!link) return undefined;
        event.preventDefault();
        return { kind: "follow", link };
      }
      if (event.target !== event.currentTarget) return undefined;
      const movement = keyboardMovement(event.key);
      if (!movement) return undefined;
      event.preventDefault();
      return { kind: "pan", dx: movement[0], dy: movement[1] };
    },

    // The wheel pans, and Ctrl or Cmd with the wheel zooms. Cancelling it stops page scrolling and browser zoom.
    wheel(event) {
      event.preventDefault();
      if (event.ctrlKey || event.metaKey) return { kind: "zoom", factor: event.deltaY < 0 ? wheelZoomStep : 1 / wheelZoomStep };
      return { kind: "pan", dx: -event.deltaX, dy: -event.deltaY };
    },
  };
}
