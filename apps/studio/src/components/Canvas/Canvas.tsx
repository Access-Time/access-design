import { showScreenLinksAttribute } from "../../rendering";
import { useShowScreenLinks, ZoomToolbar } from "../ZoomToolbar";
import { CanvasWorld } from "./CanvasWorld";
import { useCanvas } from "./useCanvas";
import type { CanvasProps } from "./canvas.types";

export type { CanvasMessage, ViewRequest } from "./canvas.types";

export function Canvas(props: CanvasProps) {
  const { changes, focusedScreen, message, showScreenLinksKey } = props;
  const { canvasRef, onKeyDown, onClick, pan, worldRef, groups, arrangementMessages, reportFrameSize, reportArrangementMetadata, percentage, zoomOut, zoomIn, fit } = useCanvas(props);
  const { showScreenLinks, toggleShowScreenLinks } = useShowScreenLinks(showScreenLinksKey);
  // The screen base styles mark all screen links below this attribute.
  const worldMarks = showScreenLinks ? { [showScreenLinksAttribute]: "" } : {};
  return (
    <>
      <main ref={canvasRef} className="canvas" aria-label="Canvas" tabIndex={0} onKeyDown={onKeyDown} onClick={onClick} {...pan}>
        <div ref={worldRef} className="canvas-world" {...worldMarks}>
          <CanvasWorld
            groups={groups}
            changes={changes}
            focusedScreen={focusedScreen}
            arrangementMessages={arrangementMessages}
            onFrameSize={reportFrameSize}
            onArrangementMetadata={reportArrangementMetadata}
          />
        </div>
      </main>
      {/* Keep the message outside the canvas so pressing it does not pan. */}
      {message && (
        <div className="canvas-message" role={message.alert ? "alert" : "status"}>
          <b>{message.title}</b>
          {message.detail}
        </div>
      )}
      <ZoomToolbar
        percentage={percentage}
        showScreenLinks={showScreenLinks}
        onZoomOut={zoomOut}
        onZoomIn={zoomIn}
        onFit={fit}
        onToggleShowScreenLinks={toggleShowScreenLinks}
      />
    </>
  );
}
