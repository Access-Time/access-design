/** Pan offsets use viewport pixels; frame coordinates use canvas pixels before zoom. */
export interface CanvasView {
  x: number;
  y: number;
  zoom: number;
}

export const initialView: CanvasView = { x: 0, y: 0, zoom: 0.65 };

export const zoomLimits = { min: 0.15, max: 2 } as const;
export const zoomStep = 1.2;
export const wheelZoomStep = 1.05;
export const keyboardPanStep = 40;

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

function availableArea(viewport: ViewportSize, panelOpen: boolean) {
  const inset = panelOpen ? Math.min(260, viewport.width * 0.32) : 50;
  // A short embed can be smaller than Studio's minimum canvas size.
  const left = Math.min(inset, viewport.width / 3);
  const top = Math.min(90, viewport.height / 4);
  return {
    left,
    top,
    width: Math.min(Math.max(150, viewport.width - inset - 50), Math.max(1, viewport.width - left - Math.min(50, viewport.width / 4))),
    height: Math.min(Math.max(200, viewport.height - 180), Math.max(1, viewport.height - 2 * top)),
  };
}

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

/** Zooms around the centre of the viewport. */
export function zoomView(view: CanvasView, factor: number, viewport: ViewportSize): CanvasView {
  return zoomViewAt(view, factor, { x: viewport.width / 2, y: viewport.height / 2 });
}

/**
 * Zooms around a point in viewport pixels, measured from the top left of the canvas.
 * The canvas point under it stays under it.
 *
 * Fit can go below the minimum zoom on a large page. From there, zooming out
 * keeps the zoom instead of jumping in to the minimum.
 */
export function zoomViewAt(view: CanvasView, factor: number, point: { x: number; y: number }): CanvasView {
  const min = Math.min(zoomLimits.min, view.zoom);
  const zoom = Math.max(min, Math.min(zoomLimits.max, view.zoom * factor));
  return {
    x: point.x - ((point.x - view.x) * zoom) / view.zoom,
    y: point.y - ((point.y - view.y) * zoom) / view.zoom,
    zoom,
  };
}

export function zoomPercentage(view: CanvasView): string {
  return `${Math.round(view.zoom * 100)}%`;
}

export function panView(view: CanvasView, dx: number, dy: number): CanvasView {
  return { ...view, x: view.x + dx, y: view.y + dy };
}
