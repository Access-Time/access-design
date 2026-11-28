import { keyboardMovement } from "./canvasModel";
import { wheelZoomStep } from "./view";

interface CanvasActions {
  panBy(dx: number, dy: number): void;
  zoomBy(factor: number): void;
}

export function canvasWheel(event: Pick<WheelEvent, "preventDefault" | "ctrlKey" | "metaKey" | "deltaX" | "deltaY">, actions: CanvasActions): void {
  event.preventDefault();
  if (event.ctrlKey || event.metaKey) actions.zoomBy(event.deltaY < 0 ? wheelZoomStep : 1 / wheelZoomStep);
  else actions.panBy(-event.deltaX, -event.deltaY);
}

export function canvasKey(event: { target: unknown; currentTarget: unknown; key: string; preventDefault(): void }, actions: CanvasActions): void {
  if (event.target !== event.currentTarget) return;
  const movement = keyboardMovement(event.key);
  if (movement) {
    event.preventDefault();
    actions.panBy(movement[0], movement[1]);
  }
}
