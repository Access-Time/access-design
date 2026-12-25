import { createCanvasInteraction, type CanvasIntent } from "./canvasInteraction";
import { updateFrameSizes, collectFrameBounds, createViewRequests } from "./canvasModel";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type PointerEvent } from "react";
import { createScreenLinkFlash, type ScreenLinkFlash } from "../../rendering";
import { resolveFrameSize, type FrameSize } from "../ScreenFrame";
import type { ArrangementMetadata } from "@access-design/shared/screenMetadata";
import { arrangeScreens, recordArrangementMetadata } from "./arrangement";
import { placeScreens } from "./placement";
import { useWorldTransform } from "./useWorldTransform";
import {
  initialView,
  panView,
  zoomPercentage,
  zoomStep,
  zoomView,
  zoomViewAt,
  type CanvasView,
  type ViewportSize,
} from "./view";

import type { CanvasProps } from "./canvas.types";

export function useCanvas({ screens, viewRequest, panel, onClearFocus, onFollowScreenLink }: CanvasProps) {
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
  const [viewRequests] = useState(createViewRequests);
  useLayoutEffect(() => {
    const next = viewRequests.apply(viewRequest, frameBounds, viewportSize, panel);
    if (next) setView(next);
  }, [viewRequests, viewRequest, frameBounds, panel]);

  const fitNow = useRef<() => void>(() => undefined);
  fitNow.current = () => {
    const next = viewRequests.fit(frameBounds, viewportSize(), panel);
    if (next) setView(next);
  };

  // Watch the canvas, not the window: a host such as Notion can size the frame
  // after the first fit without a window resize.
  const resizeNow = useRef<() => void>(() => undefined);
  resizeNow.current = () => {
    const next = viewRequests.resize(frameBounds, viewportSize(), panel);
    if (next) setView(next);
  };
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => resizeNow.current());
    observer.observe(canvas);
    return () => observer.disconnect();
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

  // Pinch midpoints come in client coordinates; the view measures from the top left of the canvas.
  const pinchBy = ({ factor, dx, dy, clientX, clientY }: Extract<CanvasIntent, { kind: "pinch" }>): void => {
    const rect = canvasRef.current?.getBoundingClientRect();
    const point = { x: clientX - (rect?.left ?? 0), y: clientY - (rect?.top ?? 0) };
    onMove();
    setView((previous) => zoomViewAt(panView(previous, dx, dy), factor, point));
  };

  const flash = useRef<ScreenLinkFlash | undefined>(undefined);
  useEffect(() => {
    const world = worldRef.current;
    if (!world) return;
    const created = createScreenLinkFlash(world);
    flash.current = created;
    return () => {
      created.stop();
      flash.current = undefined;
    };
  }, [worldRef]);

  const perform = (intent: CanvasIntent | undefined): void => {
    switch (intent?.kind) {
      case "pan": return panBy(intent.dx, intent.dy);
      case "zoom": return zoomBy(intent.factor);
      case "pinch": return pinchBy(intent);
      case "clearFocus": return onClearFocus();
      case "follow": return onFollowScreenLink(intent.link);
      case "flash": return flash.current?.flash();
      case undefined: return;
      default: return intent satisfies never;
    }
  };

  const [interaction] = useState(createCanvasInteraction);
  const onPointerEnd = (event: PointerEvent<HTMLElement>): void => perform(interaction.pointerEnd(event));
  const listeners = {
    onPointerDown: (event: PointerEvent<HTMLElement>): void => perform(interaction.pointerDown(event)),
    onPointerMove: (event: PointerEvent<HTMLElement>): void => perform(interaction.pointerMove(event)),
    onPointerUp: onPointerEnd,
    onPointerCancel: onPointerEnd,
    onClick: (event: MouseEvent<HTMLElement>): void => perform(interaction.click(event)),
    onKeyDown: (event: KeyboardEvent<HTMLElement>): void => perform(interaction.key(event)),
  };

  // React wheel listeners are passive, so this one is added directly to cancel page scrolling and browser zoom.
  const wheel = useRef<(event: WheelEvent) => void>(() => undefined);
  wheel.current = (event) => perform(interaction.wheel(event));
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (event: WheelEvent): void => wheel.current(event);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, []);

  return {
    canvasRef,
    listeners,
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
