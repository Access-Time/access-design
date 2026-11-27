import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { pageTitle } from "../../../design/pages";
import { fallbackScreenSize } from "../../../design/screenMetadata";
import type { ScreenRecord } from "../../../design/snapshot";
import type { SubscribeToChanges } from "../../hooks/useDesignChanges";
import { ScreenFrame, type FrameSize } from "../ScreenFrame";
import { ZoomToolbar } from "../ZoomToolbar";
import { placeScreens, type PlacedGroup } from "./placement";
import { usePanGesture } from "./usePanGesture";
import {
  fitView,
  focusView,
  initialView,
  keyboardPanStep,
  wheelZoomStep,
  zoomPercentage,
  zoomStep,
  zoomView,
  type CanvasView,
  type FrameBounds,
  type ViewportSize,
} from "./view";

export interface CanvasMessage {
  /** The main line, in bold. */
  title: string;
  /** An optional second line. */
  detail?: string;
  /** True for an error that needs attention. */
  alert?: boolean;
}

/**
 * A request to change the view once the shown screens have their final sizes.
 * Each new `id` is applied once. Other updates, such as a screen changing size,
 * do not change the view.
 */
export type ViewRequest = { id: number; kind: "fit" } | { id: number; kind: "focus"; path: string };

interface CanvasProps {
  /** The screens to show, such as the screens of the chosen page. */
  screens: readonly ScreenRecord[];
  /** Design-folder changes. Each shown screen loads again when its own files change. */
  subscribe: SubscribeToChanges;
  /** The path of the focused screen, if any. */
  focusedScreen: string | null;
  viewRequest: ViewRequest;
  /** Fit and focus keep screens clear of the open Pages panel. */
  panelOpen: boolean;
  /** The prototype labels page groups only when All pages is chosen. */
  showGroupLabels: boolean;
  /** Called when a press on the canvas or Escape clears the focused screen. */
  onClearFocus(): void;
  /** Shown instead of screens, for example when a page is empty. */
  message?: CanvasMessage;
}

/**
 * The pannable, zoomable canvas. Screens sit at automatically derived positions,
 * grouped by page. Dragging anywhere pans; nothing moves a screen or writes a file.
 */
export function Canvas({
  screens,
  subscribe,
  focusedScreen,
  viewRequest,
  panelOpen,
  showGroupLabels,
  onClearFocus,
  message,
}: CanvasProps) {
  const [sizes, setSizes] = useState<ReadonlyMap<string, FrameSize>>(new Map());
  const [view, setView] = useState<CanvasView>(initialView);
  const canvasRef = useRef<HTMLElement>(null);

  // Sizes of mounted frames only. A frame that is not shown has no size here.
  const reportFrameSize = useCallback((path: string, size: FrameSize | undefined) => {
    setSizes((previous) => {
      const known = previous.get(path);
      if (!size) {
        if (!known) return previous;
        const next = new Map(previous);
        next.delete(path);
        return next;
      }
      if (known?.width === size.width && known.height === size.height) return previous;
      return new Map(previous).set(path, size);
    });
  }, []);

  const groups = useMemo(
    () => placeScreens(screens, (screen) => sizes.get(screen.path)?.width ?? fallbackScreenSize.width),
    [screens, sizes],
  );

  /** Bounds of every shown screen, or `undefined` while any shown screen has no final size. */
  const frameBounds = useMemo(() => {
    const bounds = new Map<string, FrameBounds>();
    for (const placed of groups.flatMap((group) => group.screens)) {
      const size = sizes.get(placed.screen.path);
      if (!size) return undefined;
      bounds.set(placed.screen.path, { x: placed.x, y: placed.y, width: size.width, height: size.height });
    }
    return bounds;
  }, [groups, sizes]);

  const viewportSize = (): ViewportSize => {
    const rect = canvasRef.current?.getBoundingClientRect();
    return { width: rect?.width ?? window.innerWidth, height: rect?.height ?? window.innerHeight };
  };

  // Apply each view request once, as soon as every shown screen has its final size.
  // With no shown screens there is nothing to fit, so the request waits. This also
  // covers the first render, before the snapshot has loaded.
  const appliedRequest = useRef<number>(undefined);
  useLayoutEffect(() => {
    if (appliedRequest.current === viewRequest.id || !frameBounds || frameBounds.size === 0) return;
    appliedRequest.current = viewRequest.id;
    const viewport = viewportSize();
    const focused = viewRequest.kind === "focus" ? frameBounds.get(viewRequest.path) : undefined;
    const next = focused
      ? focusView(focused, viewport, panelOpen)
      : viewRequest.kind === "fit"
        ? fitView([...frameBounds.values()], viewport, panelOpen)
        : undefined;
    if (next) setView(next);
  }, [viewRequest, frameBounds, panelOpen]);

  // The prototype fits the shown screens again when the window size changes.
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

  const zoomBy = (factor: number): void => setView((previous) => zoomView(previous, factor, viewportSize()));
  const panBy = (dx: number, dy: number): void =>
    setView((previous) => ({ ...previous, x: previous.x + dx, y: previous.y + dy }));

  const pan = usePanGesture(onClearFocus, panBy);

  // Wheel pans, and Ctrl or Cmd with the wheel zooms. React wheel listeners are
  // passive, so this one is added directly to cancel page scrolling and browser zoom.
  const wheel = useRef<(event: WheelEvent) => void>(() => undefined);
  wheel.current = (event) => {
    event.preventDefault();
    if (event.ctrlKey || event.metaKey) zoomBy(event.deltaY < 0 ? wheelZoomStep : 1 / wheelZoomStep);
    else panBy(-event.deltaX, -event.deltaY);
  };
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const onWheel = (event: WheelEvent): void => wheel.current(event);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    return () => canvas.removeEventListener("wheel", onWheel);
  }, []);

  const onKeyDown = (event: KeyboardEvent<HTMLElement>): void => {
    if (event.target !== event.currentTarget) return;
    const movement = arrowMovements[event.key];
    if (movement) {
      event.preventDefault();
      panBy(movement[0], movement[1]);
    }
    if (event.key === "Escape") onClearFocus();
  };

  // Screens re-render only when their own inputs change, not on every pan step.
  const world = useMemo(
    () => (
      <CanvasWorld
        groups={groups}
        subscribe={subscribe}
        focusedScreen={focusedScreen}
        showGroupLabels={showGroupLabels}
        onFrameSize={reportFrameSize}
      />
    ),
    [groups, subscribe, focusedScreen, showGroupLabels, reportFrameSize],
  );

  return (
    <>
      <main
        ref={canvasRef}
        className="canvas"
        aria-label="Canvas"
        tabIndex={0}
        onKeyDown={onKeyDown}
        {...pan}
      >
        <div className="canvas-world" style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})` }}>
          {world}
        </div>
      </main>
      {/* Outside the canvas, as in the prototype, so pressing the message does not pan. */}
      {message && (
        <div className="canvas-message" role={message.alert ? "alert" : "status"}>
          <b>{message.title}</b>
          {message.detail}
        </div>
      )}
      <ZoomToolbar
        percentage={zoomPercentage(view)}
        onZoomOut={() => zoomBy(1 / zoomStep)}
        onZoomIn={() => zoomBy(zoomStep)}
        onFit={() => fitNow.current()}
      />
    </>
  );
}

const arrowMovements: Record<string, [number, number] | undefined> = {
  ArrowLeft: [keyboardPanStep, 0],
  ArrowRight: [-keyboardPanStep, 0],
  ArrowUp: [0, keyboardPanStep],
  ArrowDown: [0, -keyboardPanStep],
};

interface CanvasWorldProps {
  groups: readonly PlacedGroup[];
  subscribe: SubscribeToChanges;
  focusedScreen: string | null;
  showGroupLabels: boolean;
  onFrameSize(path: string, size: FrameSize | undefined): void;
}

/** Page groups and their screens, in canvas pixels. */
function CanvasWorld({ groups, subscribe, focusedScreen, showGroupLabels, onFrameSize }: CanvasWorldProps) {
  return groups.map((group) => (
    <section key={group.page} className="page-group" aria-label={pageTitle(group.page)}>
      {showGroupLabels && (
        <p className="page-group-label" aria-hidden="true" style={{ left: group.labelX, top: group.labelY }}>
          {pageTitle(group.page)}
        </p>
      )}
      {group.screens.map((placed) => (
        <div key={placed.screen.path} className="screen-slot" style={{ left: placed.x, top: placed.y, width: placed.width }}>
          <ScreenFrame
            path={placed.screen.path}
            subscribe={subscribe}
            focused={placed.screen.path === focusedScreen}
            onFrameSize={onFrameSize}
          />
        </div>
      ))}
    </section>
  ));
}
