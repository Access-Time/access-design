import { memo } from "react";
import { pageTitle } from "@access-design/shared/pages";
import type { DesignChangeFeed } from "../../lib/designChangeFeed";
import { ScreenFrame, type FrameSize } from "../ScreenFrame";
import type { PlacedGroup } from "./placement";

interface CanvasWorldProps {
  groups: readonly PlacedGroup[];
  changes: DesignChangeFeed;
  focusedScreen: string | null;
  showGroupLabels: boolean;
  onFrameSize(path: string, size: FrameSize | undefined): void;
}

export const CanvasWorld = memo(function CanvasWorld({
  groups,
  changes,
  focusedScreen,
  showGroupLabels,
  onFrameSize,
}: CanvasWorldProps) {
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
            changes={changes}
            focused={placed.screen.path === focusedScreen}
            onFrameSize={onFrameSize}
          />
        </div>
      ))}
    </section>
  ));
});
