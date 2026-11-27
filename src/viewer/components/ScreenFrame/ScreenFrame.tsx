import { memo, useId, useLayoutEffect, useRef, useState, type ReactNode, type Ref } from "react";
import { fallbackScreenSize, resolveScreenSize, type ResolvedScreenSize } from "../../../design/screenMetadata";
import type { SubscribeToChanges } from "../../hooks/useDesignChanges";
import { useScreenVersion } from "./useScreenVersion";

interface ScreenFrameProps {
  /** Normalized screen path relative to the design folder. */
  path: string;
  /**
   * Design-folder changes. The screen loads again only when a change touches
   * its source or a file that it references.
   */
  subscribe: SubscribeToChanges;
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

/**
 * Shows one screen as the prototype frame: a 33px label row with the screen
 * name and its size, then the screen body at its resolved size.
 */
export const ScreenFrame = memo(function ScreenFrame({ path, subscribe, focused = false, onFrameSize }: ScreenFrameProps) {
  const state = useScreenVersion(path, subscribe);
  const [size, setSize] = useState<ResolvedScreenSize>();
  const hostRef = useRef<HTMLDivElement>(null);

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
