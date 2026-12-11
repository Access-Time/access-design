import { memo } from "react";
import { pageTitle } from "@access-design/shared/pages";
import type { DesignChangeFeed } from "../../lib/designChangeFeed";
import type { DesignFiles } from "../../rendering";
import type { ArrangementMetadata } from "@access-design/shared/screenMetadata";
import { ScreenFrame, type FrameSize } from "../ScreenFrame";
import type { PlacedGroup } from "./placement";

interface CanvasWorldProps {
  groups: readonly PlacedGroup[];
  changes: DesignChangeFeed;
  files: DesignFiles;
  focusedScreen: string | null;
  /** Arrangement problems keyed by screen path. */
  arrangementMessages: ReadonlyMap<string, readonly string[]>;
  onFrameSize(path: string, size: FrameSize | undefined): void;
  onArrangementMetadata(path: string, metadata: ArrangementMetadata | undefined): void;
}

export const CanvasWorld = memo(function CanvasWorld({
  groups,
  changes,
  files,
  focusedScreen,
  arrangementMessages,
  onFrameSize,
  onArrangementMetadata,
}: CanvasWorldProps) {
  return groups.map((group) => (
    <section key={group.page} className="page-group" aria-label={pageTitle(group.page)}>
      {group.screens.map((placed) => (
        <div key={placed.screen.path} className="screen-slot" style={{ left: placed.x, top: placed.y, width: placed.width }}>
          <ScreenFrame
            path={placed.screen.path}
            changes={changes}
            files={files}
            focused={placed.screen.path === focusedScreen}
            arrangementMessages={arrangementMessages.get(placed.screen.path)}
            onFrameSize={onFrameSize}
            onArrangementMetadata={onArrangementMetadata}
          />
        </div>
      ))}
    </section>
  ));
});
