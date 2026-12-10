import { canvasClick, canvasKey, canvasPress, canvasWheel } from "./canvasEvents";
import { updateFrameSizes, collectFrameBounds, createViewRequests } from "./canvasModel";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent } from "react";
import { findScreenLink } from "../../rendering";
import { resolveFrameSize, type FrameSize } from "../ScreenFrame";
import type { ArrangementMetadata } from "@access-design/shared/screenMetadata";
import { arrangeScreens, recordArrangementMetadata } from "./arrangement";
import { placeScreens } from "./placement";
import { usePanGesture } from "./usePanGesture";
import { useScreenLinkFlash } from "./useScreenLinkFlash";
import { useWorldTransform } from "./useWorldTransform";
import {
  fitView,
  initialView,
  panView,
  zoomPercentage,
  zoomStep,
  zoomView,
  type CanvasView,
  type ViewportSize,
} from "./view";

import type { CanvasProps } from "./canvas.types";

export function useCanvas({ screens, viewRequest, panelOpen, onClearFocus, onFollowScreenLink }: CanvasProps) {
  const [sizes, setSizes] = useState<ReadonlyMap<string, FrameSize>>(new Map());
  const [arrangementMetadata, setArrangementMetadata] = useState<ReadonlyMap<string, ArrangementMetadata>>(new Map());
  const [view, setView] = useState<CanvasView>(initialView);
  const canvasRef = useRef<HTMLElement>(null);

  // Sizes of mounted frames only. A frame that is not shown has no size here.
  const reportFrameSize = useCallback((path: string, size: FrameSize | undefined) => {
    setSizes((previous) => updateFrameSizes(previous, path, size));
  }, []);

  // Arrangement metadata of the version each frame shows, from the same source it renders.
  const reportArrangementMetadata = useCallback((path: string, metadata: ArrangementMetadata | undefined) => {
    setArrangementMetadata((previous) => recordArrangementMetadata(previous, path, metadata));
  }, []);

  const arrangement = useMemo(() => arrangeScreens(screens, arrangementMetadata), [screens, arrangementMetadata]);

  // A frame that has not reported yet is placed at the size of a screen with no known size.
  const groups = useMemo(
    () =>
      placeScreens(
        arrangement.screens.map(({ screen, cell }) => ({
          screen,
          ...(sizes.get(screen.path) ?? resolveFrameSize()),
          cell,
        })),
      ),
    [sizes, arrangement],
  );

  /** Bounds of every shown screen, or `undefined` while any shown screen has no final size. */
  const frameBounds = useMemo(() => collectFrameBounds(groups, sizes), [groups, sizes]);

  const viewportSize = (): ViewportSize => {
    const rect = canvasRef.current?.getBoundingClientRect();
    return { width: rect?.width ?? window.innerWidth, height: rect?.height ?? window.innerHeight };
  };

  // Apply each view request once, as soon as every shown screen has its final size.
  // With no shown screens there is nothing to fit, so the request waits. This also
  // covers the first render, before the screens have loaded.
  const [applyRequest] = useState(createViewRequests);
  useLayoutEffect(() => {
    const next = applyRequest(viewRequest, frameBounds, viewportSize, panelOpen);
    if (next) setView(next);
  }, [applyRequest, viewRequest, frameBounds, panelOpen]);

  const fitNow = useRef<() => void>(() => undefined);
  fitNow.current = () => {
    const next = frameBounds && fitView([...frameBounds.values()], viewportSize(), panelOpen);
    if (next) setView(next);
  };
  useEffect(() => {
    const onResize = (): void => fitNow.current();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);

  const { worldRef, onMove } = useWorldTransform(`translate(${view.x}px, ${view.y}px) scale(${view.zoom})`, view.zoom);

  const zoomBy = (factor: number): void => {
    onMove();
    setView((previous) => zoomView(previous, factor, viewportSize()));
  };
  const panBy = (dx: number, dy: number): void => {
    onMove();
    setView((previous) => panView(previous, dx, dy));
  };

  const linkActions = { screenLinkAt: findScreenLink, followScreenLink: onFollowScreenLink };
  const flashScreenLinks = useScreenLinkFlash(worldRef);
  const { pressMoved, ...pan } = usePanGesture((event) => canvasPress(event, { ...linkActions, clearFocus: onClearFocus }), panBy);
  const onClick = (event: MouseEvent<HTMLElement>): void =>
    canvasClick({ target: event.target, detail: event.detail, moved: pressMoved() }, { ...linkActions, flashScreenLinks });

  // Wheel pans, and Ctrl or Cmd with the wheel zooms. React wheel listeners are
  // passive, so this one is added directly to cancel page scrolling and browser zoom.
  const wheel = useRef<(event: WheelEvent) => void>(() => undefined);
  wheel.current = (event) => canvasWheel(event, { panBy, zoomBy });
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (event: WheelEvent): void => wheel.current(event);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>): void =>
    canvasKey(event, { panBy, zoomBy, ...linkActions });

  return {
    canvasRef,
    onKeyDown,
    onClick,
    pan,
    worldRef,
    groups,
    arrangementMessages: arrangement.messages,
    reportFrameSize,
    reportArrangementMetadata,
    percentage: zoomPercentage(view),
    zoomOut: () => zoomBy(1 / zoomStep),
    zoomIn: () => zoomBy(zoomStep),
    fit: () => fitNow.current(),
  };
}
