import { memo } from "react";
import { pageTitle } from "@access-design/shared/pages";
import type { DesignChangeFeed } from "../../lib/designChangeFeed";
import type { ScreenArrangement } from "@access-design/shared/screenMetadata";
import { ScreenFrame, type FrameSize } from "../ScreenFrame";
import type { PlacedGroup } from "./placement";

interface CanvasWorldProps {
  groups: readonly PlacedGroup[];
  changes: DesignChangeFeed;
  focusedScreen: string | null;
  /** Arrangement problems keyed by screen path. */
  arrangementMessages: ReadonlyMap<string, readonly string[]>;
  onFrameSize(path: string, size: FrameSize | undefined): void;
  onArrangement(path: string, arrangement: ScreenArrangement | undefined): void;
}

const noMessages: readonly string[] = [];

export const CanvasWorld = memo(function CanvasWorld({
  groups,
  changes,
  focusedScreen,
  arrangementMessages,
  onFrameSize,
  onArrangement,
}: CanvasWorldProps) {
  return groups.map((group) => (
    <section key={group.page} className="page-group" aria-label={pageTitle(group.page)}>
      {group.screens.map((placed) => (
        <div key={placed.screen.path} className="screen-slot" style={{ left: placed.x, top: placed.y, width: placed.width }}>
          <ScreenFrame
            path={placed.screen.path}
            changes={changes}
            focused={placed.screen.path === focusedScreen}
            arrangementMessages={arrangementMessages.get(placed.screen.path) ?? noMessages}
            onFrameSize={onFrameSize}
            onArrangement={onArrangement}
          />
        </div>
      ))}
    </section>
  ));
});
