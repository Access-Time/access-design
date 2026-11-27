/**
 * The canvas view: a pan offset in viewport pixels and a zoom factor. A canvas
 * point (x, y) appears at (x * zoom + view.x, y * zoom + view.y) inside the
 * canvas element. The view is session state only. It is never stored.
 *
 * The numbers below are the approved prototype's (`fit`, `focusFrame`, and
 * `zoomBy` in its viewer template).
 */
export interface CanvasView {
  x: number;
  y: number;
  zoom: number;
}

/** The view before the first Fit, as in the prototype. */
export const initialView: CanvasView = { x: 0, y: 0, zoom: 0.65 };

export const zoomLimits = { min: 0.15, max: 2 } as const;
/** Zoom out divides by this step and zoom in multiplies by it. */
export const zoomStep = 1.2;
/** Ctrl or Cmd with the wheel zooms by this smaller step. */
export const wheelZoomStep = 1.05;
/** Arrow keys pan by this many viewport pixels. */
export const keyboardPanStep = 40;

/** Height of the screen label above each screen body. */
export const frameHeadHeight = 33;

/** A shown screen in canvas pixels. `y` is the top of its label; `height` is the body height. */
export interface FrameBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ViewportSize {
  width: number;
  height: number;
}

/**
 * The area that Fit and focus use. It starts to the right of the open Pages
 * panel and leaves room above the toolbar.
 */
function availableArea(viewport: ViewportSize, panelOpen: boolean) {
  const inset = panelOpen ? Math.min(260, viewport.width * 0.32) : 50;
  return {
    left: inset,
    top: 90,
    width: Math.max(150, viewport.width - inset - 50),
    height: Math.max(200, viewport.height - 180),
  };
}

/**
 * Fits every frame, with its label and the page label above it, into the
 * available area. Fit never magnifies beyond 100%. Returns `undefined` when
 * there is nothing to fit.
 */
export function fitView(frames: readonly FrameBounds[], viewport: ViewportSize, panelOpen: boolean): CanvasView | undefined {
  if (frames.length === 0) return undefined;
  const left = Math.min(...frames.map((frame) => frame.x));
  const top = Math.min(...frames.map((frame) => frame.y)) - 35;
  const right = Math.max(...frames.map((frame) => frame.x + frame.width));
  const bottom = Math.max(...frames.map((frame) => frame.y + frame.height + frameHeadHeight));
  const area = availableArea(viewport, panelOpen);
  const zoom = Math.min(area.width / (right - left), area.height / (bottom - top), 1);
  return {
    x: area.left + (area.width - (right - left) * zoom) / 2 - left * zoom,
    y: area.top + (area.height - (bottom - top) * zoom) / 2 - top * zoom,
    zoom,
  };
}

/** Centres one frame and its label in the available area, at no more than 100%. */
export function focusView(frame: FrameBounds, viewport: ViewportSize, panelOpen: boolean): CanvasView {
  const area = availableArea(viewport, panelOpen);
  const fullHeight = frame.height + frameHeadHeight;
  const zoom = Math.min(area.width / frame.width, area.height / fullHeight, 1);
  return {
    x: area.left + (area.width - frame.width * zoom) / 2 - frame.x * zoom,
    y: area.top + (area.height - fullHeight * zoom) / 2 - frame.y * zoom,
    zoom,
  };
}

/** Multiplies the zoom, within its limits, about the centre of the canvas. */
export function zoomView(view: CanvasView, factor: number, viewport: ViewportSize): CanvasView {
  const zoom = Math.max(zoomLimits.min, Math.min(zoomLimits.max, view.zoom * factor));
  const cx = viewport.width / 2;
  const cy = viewport.height / 2;
  return {
    x: cx - ((cx - view.x) * zoom) / view.zoom,
    y: cy - ((cy - view.y) * zoom) / view.zoom,
    zoom,
  };
}

/** The zoom percentage shown in the toolbar. */
export function zoomPercentage(view: CanvasView): string {
  return `${Math.round(view.zoom * 100)}%`;
}
