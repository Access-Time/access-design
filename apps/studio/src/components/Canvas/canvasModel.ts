import type { FrameSize } from "../ScreenFrame";
import type { PlacedGroup } from "./placement";
import type { ViewRequest, ViewTarget } from "./canvas.types";
import { fitView, focusView, keyboardPanStep, type FrameBounds, type PanelSpace, type ViewportSize } from "./view";

export function updateFrameSizes(
  previous: ReadonlyMap<string, FrameSize>,
  path: string,
  size?: FrameSize,
): ReadonlyMap<string, FrameSize> {
  const known = previous.get(path);
  if (!size) {
    if (!known) return previous;
    const next = new Map(previous);
    next.delete(path);
    return next;
  }
  if (known?.width === size.width && known.height === size.height) return previous;
  return new Map(previous).set(path, size);
}

export function collectFrameBounds(
  groups: readonly PlacedGroup[],
  sizes: ReadonlyMap<string, FrameSize>,
): ReadonlyMap<string, FrameBounds> | undefined {
  const bounds = new Map<string, FrameBounds>();
  for (const placed of groups.flatMap((group) => group.screens)) {
    const size = sizes.get(placed.screen.path);
    if (!size) return undefined;
    bounds.set(placed.screen.path, { x: placed.x, y: placed.y, width: size.width, height: size.height });
  }
  return bounds;
}

export function requestedView(
  request: ViewTarget,
  bounds: ReadonlyMap<string, FrameBounds>,
  viewport: ViewportSize,
  panel: PanelSpace,
) {
  const focused = request.kind === "focus" ? bounds.get(request.path) : undefined;
  if (focused) return focusView(focused, viewport, panel);
  if (request.kind === "fit") return fitView([...bounds.values()], viewport, panel);
  return undefined;
}

export function keyboardMovement(key: string): readonly [number, number] | undefined {
  const movements: Record<string, readonly [number, number] | undefined> = {
    ArrowLeft: [keyboardPanStep, 0],
    ArrowRight: [-keyboardPanStep, 0],
    ArrowUp: [0, keyboardPanStep],
    ArrowDown: [0, -keyboardPanStep],
  };
  return movements[key];
}

/**
 * Apply each request once after all shown frames have final bounds. Remember the
 * last fit or focus and the canvas size it used. When the canvas gets another
 * size, apply that fit or focus again in the current panel space, so no shown
 * screen is left cut off at an edge. Opening or closing the Pages panel alone
 * does not move the view.
 */
export function createViewRequests() {
  let applied: number | undefined;
  let shown: { target: ViewTarget; viewport: ViewportSize } | undefined;
  const show = (
    target: ViewTarget,
    bounds: ReadonlyMap<string, FrameBounds>,
    viewport: ViewportSize,
    panel: PanelSpace,
  ) => {
    const view = requestedView(target, bounds, viewport, panel);
    if (view) shown = { target, viewport };
    return view;
  };
  return {
    apply(
      request: ViewRequest,
      bounds: ReadonlyMap<string, FrameBounds> | undefined,
      viewport: () => ViewportSize,
      panel: PanelSpace,
    ) {
      if (applied === request.id || !bounds || bounds.size === 0) return undefined;
      applied = request.id;
      return show(request, bounds, viewport(), panel);
    },
    fit(bounds: ReadonlyMap<string, FrameBounds> | undefined, viewport: ViewportSize, panel: PanelSpace) {
      return bounds && show({ kind: "fit" }, bounds, viewport, panel);
    },
    /** Apply the last fit or focus again if the canvas size changed since. */
    resize(bounds: ReadonlyMap<string, FrameBounds> | undefined, viewport: ViewportSize, panel: PanelSpace) {
      if (!shown || !bounds) return undefined;
      if (shown.viewport.width === viewport.width && shown.viewport.height === viewport.height) return undefined;
      return show(shown.target, bounds, viewport, panel);
    },
  };
}
