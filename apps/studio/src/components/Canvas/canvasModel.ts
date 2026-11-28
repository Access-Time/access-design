import type { FrameSize } from "../ScreenFrame";
import type { PlacedGroup } from "./placement";
import type { ViewRequest } from "./canvas.types";
import { fitView, focusView, keyboardPanStep, type FrameBounds, type ViewportSize } from "./view";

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
  request: ViewRequest,
  bounds: ReadonlyMap<string, FrameBounds>,
  viewport: ViewportSize,
  panelOpen: boolean,
) {
  const focused = request.kind === "focus" ? bounds.get(request.path) : undefined;
  if (focused) return focusView(focused, viewport, panelOpen);
  if (request.kind === "fit") return fitView([...bounds.values()], viewport, panelOpen);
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

/** Apply a request once after all shown frames have final bounds. */
export function createViewRequests() {
  let applied: number | undefined;
  return (
    request: ViewRequest,
    bounds: ReadonlyMap<string, FrameBounds> | undefined,
    viewport: () => ViewportSize,
    panelOpen: boolean,
  ) => {
    if (applied === request.id || !bounds || bounds.size === 0) return undefined;
    applied = request.id;
    return requestedView(request, bounds, viewport(), panelOpen);
  };
}
