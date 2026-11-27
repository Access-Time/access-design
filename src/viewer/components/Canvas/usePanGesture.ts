import { useRef, type PointerEvent as ReactPointerEvent } from "react";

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
export function usePanGesture(onPress: () => void, onPan: (dx: number, dy: number) => void) {
  const drag = useRef<Drag | undefined>(undefined);
  const last = useRef({ x: 0, y: 0 });

  const onPointerDown = (event: ReactPointerEvent<HTMLElement>): void => {
    if (event.button !== 0 || !event.isPrimary) return;
    drag.current = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, captured: false };
    last.current = { x: event.clientX, y: event.clientY };
    onPress();
  };

  const onPointerMove = (event: ReactPointerEvent<HTMLElement>): void => {
    const current = drag.current;
    if (!current || current.pointerId !== event.pointerId) return;
    const travelled = Math.abs(event.clientX - current.startX) + Math.abs(event.clientY - current.startY);
    if (!current.captured && travelled > captureDistance) {
      current.captured = true;
      event.currentTarget.setPointerCapture(event.pointerId);
    }
    onPan(event.clientX - last.current.x, event.clientY - last.current.y);
    last.current = { x: event.clientX, y: event.clientY };
  };

  const onPointerEnd = (event: ReactPointerEvent<HTMLElement>): void => {
    if (drag.current?.pointerId === event.pointerId) drag.current = undefined;
  };

  return { onPointerDown, onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd };
}
