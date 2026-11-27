import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { resolveScreenSize, type ResolvedScreenSize } from "../../../design/screenMetadata";
import { screenSourceUrl } from "../../lib/screenSourceUrl";
import { prepareScreen, type PreparedScreen } from "../../rendering";

interface ScreenFrameProps {
  /** Normalized screen path relative to the design folder. */
  path: string;
  /** Design-folder revision. A new value reloads the screen source and its styles. */
  revision: number;
  /** True when navigation focused this screen. */
  focused?: boolean;
  /** Receives the frame size whenever it changes, so the canvas can place the screen. */
  onFrameSize?: (path: string, size: FrameSize) => void;
}

/** The resolved outer size of a screen, in CSS pixels. */
export interface FrameSize {
  width: number;
  height: number;
}

type FrameState =
  | { status: "loading" }
  | { status: "failed"; message: string }
  /** `rejected` holds the problems of a newer version that did not replace `screen`. */
  | { status: "ready"; screen: PreparedScreen; rejected?: string[] };

/** Shows one screen at its resolved size, labelled with its name. */
export function ScreenFrame({ path, revision, focused = false, onFrameSize }: ScreenFrameProps) {
  const [state, setState] = useState<FrameState>({ status: "loading" });
  const [size, setSize] = useState<ResolvedScreenSize>();
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let current = true;
    prepareScreen(screenSourceUrl(path), path).then(
      (screen) => current && setState((previous) => acceptVersion(previous, screen)),
      (error: unknown) =>
        current && setState((previous) => acceptFailure(previous, error instanceof Error ? error.message : String(error))),
    );
    return () => {
      current = false;
    };
  }, [path, revision]);

  const shown = state.status === "ready" ? state.screen : undefined;

  // Mount before paint, so the frame never shows at a provisional size.
  useLayoutEffect(() => {
    if (!shown || !hostRef.current) return;
    const mounted = shown.mount(hostRef.current);
    setSize(resolveScreenSize(shown.size, mounted.cssSize));
    return mounted.remove;
  }, [shown]);

  // Until the CSS size is read, metadata and the fallback give a provisional size.
  const frame = shown ? (size ?? resolveScreenSize(shown.size, {})) : undefined;
  const width = frame?.width;
  const height = frame?.height;
  useLayoutEffect(() => {
    if (width !== undefined && height !== undefined) onFrameSize?.(path, { width, height });
  }, [path, width, height, onFrameSize]);

  const ariaCurrent = focused ? "true" : undefined;
  if (state.status === "failed") {
    return (
      <figure className="screen-frame" aria-current={ariaCurrent}>
        <figcaption className="screen-label">{path}</figcaption>
        <p className="screen-error" role="alert">
          {state.message}
        </p>
      </figure>
    );
  }
  if (state.status === "loading" || !frame) {
    return (
      <figure className="screen-frame" aria-current={ariaCurrent} aria-busy="true">
        <figcaption className="screen-label">{path}</figcaption>
      </figure>
    );
  }
  const messages = state.rejected
    ? [...state.rejected, "Showing the last valid version of this screen."]
    : state.screen.diagnostics.map((diagnostic) => diagnostic.message);
  return (
    <figure className="screen-frame" aria-current={ariaCurrent}>
      <figcaption className="screen-label">{state.screen.name}</figcaption>
      {messages.length > 0 && (
        <ul className="screen-diagnostics" aria-label="Screen diagnostics">
          {messages.map((message) => (
            <li key={message}>{message}</li>
          ))}
        </ul>
      )}
      <div className="screen-host" ref={hostRef} style={{ width: frame.width, height: frame.height }} />
    </figure>
  );
}

/**
 * A version with metadata diagnostics does not replace a valid shown version.
 * On first load, or when the shown version has diagnostics too, it is shown with
 * CSS or fallback sizes for the affected axes.
 */
function acceptVersion(previous: FrameState, next: PreparedScreen): FrameState {
  const keepPrevious =
    previous.status === "ready" && next.diagnostics.length > 0 && previous.screen.diagnostics.length === 0;
  if (keepPrevious) return { ...previous, rejected: next.diagnostics.map((diagnostic) => diagnostic.message) };
  return { status: "ready", screen: next };
}

/** A failed reload, such as a file read during a save, keeps the shown version. */
function acceptFailure(previous: FrameState, message: string): FrameState {
  if (previous.status === "ready") return { ...previous, rejected: [message] };
  return { status: "failed", message };
}
