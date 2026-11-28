import { memo, useId, type ReactNode, type Ref } from "react";
import type { DesignChangeFeed } from "../../lib/designChangeFeed";
import { useScreenFrame } from "./useScreenFrame";
import type { FrameSize, FrameSizeReport } from "./watchScreenFrame";

export interface ScreenFrameProps {
  path: string;
  changes: DesignChangeFeed;
  focused?: boolean;
  /** Keep this function stable. A new function starts a new watch of the screen. */
  onFrameSize?: FrameSizeReport;
}

export const ScreenFrame = memo(function ScreenFrame({ path, changes, focused = false, onFrameSize }: ScreenFrameProps) {
  const state = useScreenFrame(path, changes, onFrameSize);

  if (state.status === "loading") return <Frame name={path} focused={focused} busy />;
  if (state.status === "failed") {
    return (
      <Frame name={path} size={state.size} focused={focused}>
        <p className="screen-error" role="alert">
          {state.message}
        </p>
      </Frame>
    );
  }
  return (
    <Frame
      name={state.name}
      size={state.size}
      focused={focused}
      hostRef={state.attach}
      diagnostics={
        state.messages.length > 0 && (
          <ul className="screen-diagnostics" aria-label="Screen diagnostics">
            {state.messages.map((message) => (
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
  size?: FrameSize;
  focused: boolean;
  busy?: boolean;
  hostRef?: Ref<HTMLDivElement>;
  children?: ReactNode;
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
