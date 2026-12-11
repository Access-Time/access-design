import { memo, useId, type ReactNode, type Ref } from "react";
import type { DesignChangeFeed } from "../../lib/designChangeFeed";
import type { DesignFiles } from "../../rendering";
import { frameDiagnostics } from "./frameDiagnostics";
import { useScreenFrame } from "./useScreenFrame";
import type { FrameArrangementMetadataReport, FrameSize, FrameSizeReport } from "./watchScreenFrame";

export interface ScreenFrameProps {
  path: string;
  changes: DesignChangeFeed;
  files: DesignFiles;
  focused?: boolean;
  /** Problems with the screen's place in its page's screen arrangement. */
  arrangementMessages?: readonly string[];
  /** Keep these functions stable. A new function starts a new watch of the screen. */
  onFrameSize?: FrameSizeReport;
  onArrangementMetadata?: FrameArrangementMetadataReport;
}

export const ScreenFrame = memo(function ScreenFrame({
  path,
  changes,
  files,
  focused = false,
  arrangementMessages,
  onFrameSize,
  onArrangementMetadata,
}: ScreenFrameProps) {
  const state = useScreenFrame(path, changes, files, onFrameSize, onArrangementMetadata);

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
  const diagnostics = frameDiagnostics(state.messages, arrangementMessages);
  return (
    <Frame
      name={state.name}
      size={state.size}
      focused={focused}
      hostRef={state.attach}
      diagnostics={
        diagnostics && (
          <ul className="screen-diagnostics" aria-label="Screen diagnostics" title={diagnostics.fullText}>
            {diagnostics.messages.map((message) => (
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
