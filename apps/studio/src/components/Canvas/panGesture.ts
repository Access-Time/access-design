export interface PanPointerEvent {
  button: number; isPrimary: boolean; pointerId: number; clientX: number; clientY: number;
  target: unknown;
  currentTarget: { setPointerCapture(id: number): void };
}

/** A press must move this far, in viewport pixels, before the canvas captures the pointer. */
const captureDistance = 3;

interface Drag {
  pointerId: number;
  startX: number;
  startY: number;
  captured: boolean;
}

/**
 * Pans the canvas when the primary button drags on the background or on a
 * screen body. Screens never move.
 *
 * The gesture reads pointer events only. Screen previews cancel the default
 * action of `mousedown`, so the gesture must not depend on `defaultPrevented`.
 * It also does not cancel anything itself: a press without movement stays an
 * ordinary click on the element under the pointer, so feedback tools still
 * receive the real internal target. The pointer is captured only after the
 * press moves, so a drag that leaves the canvas continues to pan.
 */
export function createPanGesture(onPress: (event: PanPointerEvent) => void, onPan: (dx: number, dy: number) => void) {
  let drag: Drag | undefined;
  let last = { x: 0, y: 0 };
  let moved = false;

  const onPointerDown = (event: PanPointerEvent): void => {
    if (event.button !== 0 || !event.isPrimary) return;
    drag = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, captured: false };
    moved = false;
    last = { x: event.clientX, y: event.clientY };
    onPress(event);
  };

  const onPointerMove = (event: PanPointerEvent): void => {
    const current = drag;
    if (!current || current.pointerId !== event.pointerId) return;
    const travelled = Math.abs(event.clientX - current.startX) + Math.abs(event.clientY - current.startY);
    if (!current.captured && travelled > captureDistance) {
      current.captured = true;
      moved = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    onPan(event.clientX - last.x, event.clientY - last.y);
    last = { x: event.clientX, y: event.clientY };
  };

  const onPointerEnd = (event: PanPointerEvent): void => {
    if (drag?.pointerId === event.pointerId) drag = undefined;
  };

  // The click after a release comes after `pointerup`, so the value stays until the next press.
  const pressMoved = (): boolean => moved;

  return { onPointerDown, onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd, pressMoved };
}
