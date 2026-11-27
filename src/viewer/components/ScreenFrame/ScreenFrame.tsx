import { memo, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { fallbackScreenSize, resolveScreenSize, type ResolvedScreenSize } from "../../../design/screenMetadata";
import { screenSourceUrl } from "../../lib/screenSourceUrl";
import { prepareScreen, type PreparedScreen } from "../../rendering";

interface ScreenFrameProps {
  /** Normalized screen path relative to the design folder. */
  path: string;
  /** Design-folder revision. A new value reloads the screen source and its styles. */
  revision: number;
  /** True when navigation focused this screen. */
  focused?: boolean;
  /**
   * Receives the final frame size once the screen is mounted, and again whenever
   * it changes. A screen that fails to load reports the fallback size. The size
   * is never reported before it is final, so the canvas can fit and focus on it.
   * On unmount the frame reports `undefined`.
   */
  onFrameSize?: (path: string, size: FrameSize | undefined) => void;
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

/**
 * Shows one screen as the prototype frame: a 33px label row with the screen
 * name and its size, then the screen body at its resolved size.
 */
export const ScreenFrame = memo(function ScreenFrame({ path, revision, focused = false, onFrameSize }: ScreenFrameProps) {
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

  const failed = state.status === "failed";
  const reported = failed ? fallbackScreenSize : size;
  const reportedWidth = reported?.width;
  const reportedHeight = reported?.height;
  useLayoutEffect(() => {
    if (reportedWidth !== undefined && reportedHeight !== undefined) {
      onFrameSize?.(path, { width: reportedWidth, height: reportedHeight });
    }
  }, [path, reportedWidth, reportedHeight, onFrameSize]);
  // A frame that is no longer shown withdraws its size. The file can change
  // while it is hidden, so a remembered size could be stale when it returns.
  useLayoutEffect(() => () => onFrameSize?.(path, undefined), [path, onFrameSize]);

  if (state.status === "failed") {
    return (
      <Frame name={path} size={fallbackScreenSize} focused={focused}>
        <p className="screen-error" role="alert">
          {state.message}
        </p>
      </Frame>
    );
  }
  if (state.status === "loading") return <Frame name={path} focused={focused} busy />;

  // Until the CSS size is read, metadata and the fallback give a provisional size.
  const frame = size ?? resolveScreenSize(state.screen.size, {});
  const messages = state.rejected
    ? [...state.rejected, "Showing the last valid version of this screen."]
    : state.screen.diagnostics.map((diagnostic) => diagnostic.message);
  return (
    <Frame
      name={state.screen.name}
      size={frame}
      focused={focused}
      hostRef={hostRef}
      diagnostics={
        messages.length > 0 && (
          <ul className="screen-diagnostics" aria-label="Screen diagnostics">
            {messages.map((message) => (
              <li key={message}>{message}</li>
            ))}
          </ul>
        )
      }
    />
  );
});

interface FrameProps {
  name: string;
  /** The body size. Omitted while the screen loads. */
  size?: FrameSize;
  focused: boolean;
  busy?: boolean;
  hostRef?: Ref<HTMLDivElement>;
  /** Content of the body when no screen is mounted into it, such as a load error. */
  children?: ReactNode;
  /** Shown below the body, so the label row keeps the prototype's height. */
  diagnostics?: ReactNode;
}

function Frame({ name, size, focused, busy, hostRef, children, diagnostics }: FrameProps) {
  const nameId = useId();
  return (
    <figure
      className="screen-frame"
      aria-labelledby={nameId}
      aria-current={focused ? "true" : undefined}
      aria-busy={busy ? "true" : undefined}
    >
      <figcaption className="frame-head">
        <span id={nameId}>{name}</span>
        {size && <span>{`${size.width} × ${size.height}`}</span>}
      </figcaption>
      {size && (
        <div className="screen-host" ref={hostRef} style={{ width: size.width, height: size.height }}>
          {children}
        </div>
      )}
      {diagnostics}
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
