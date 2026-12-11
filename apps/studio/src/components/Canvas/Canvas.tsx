import { ZoomToolbar } from "../ZoomToolbar";
import { CanvasWorld } from "./CanvasWorld";
import { useCanvas } from "./useCanvas";
import type { CanvasProps } from "./canvas.types";

export type { CanvasMessage, ViewRequest } from "./canvas.types";

export function Canvas(props: CanvasProps) {
  const { changes, files, focusedScreen, message } = props;
  const { canvasRef, listeners, worldRef, groups, arrangementMessages, reportFrameSize, reportArrangementMetadata, percentage, zoomOut, zoomIn, fit } = useCanvas(props);
  return (
    <>
      <main ref={canvasRef} className="canvas" aria-label="Canvas" tabIndex={0} {...listeners}>
        <div ref={worldRef} className="canvas-world">
          <CanvasWorld
            groups={groups}
            changes={changes}
            files={files}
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
      <ZoomToolbar percentage={percentage} onZoomOut={zoomOut} onZoomIn={zoomIn} onFit={fit} />
    </>
  );
}
