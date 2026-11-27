import { useCallback, useEffect, useId, useRef, useState } from "react";
import { pageTitle } from "../../../design/pages";
import { fallbackScreenSize } from "../../../design/screenMetadata";
import type { ScreenRecord } from "../../../design/snapshot";
import { ScreenFrame, type FrameSize } from "../ScreenFrame";
import { placeScreens } from "./placement";

export interface CanvasMessage {
  text: string;
  /** True for an error that needs attention. */
  alert?: boolean;
}

interface CanvasProps {
  /** The screens to show, such as the screens of the chosen page. */
  screens: readonly ScreenRecord[];
  /** Design-folder revision. A new value reloads every shown screen. */
  revision: number;
  /** The path of the focused screen, if any. */
  focusedScreen: string | null;
  /** Increases each time navigation asks to bring the focused screen into view. */
  focusRequest: number;
  /** Shown instead of screens, for example when a page is empty. */
  message?: CanvasMessage;
}

/**
 * Shows screens at automatically derived positions, grouped by page. Placement
 * uses each screen's resolved frame width. Until a screen reports its size, the
 * fallback width holds its place.
 */
export function Canvas({ screens, revision, focusedScreen, focusRequest, message }: CanvasProps) {
  const [widths, setWidths] = useState<ReadonlyMap<string, number>>(new Map());
  const slots = useRef(new Map<string, HTMLDivElement>());
  const labelId = useId();

  const reportFrameSize = useCallback((path: string, size: FrameSize) => {
    setWidths((previous) => (previous.get(path) === size.width ? previous : new Map(previous).set(path, size.width)));
  }, []);

  const groups = placeScreens(screens, (screen) => widths.get(screen.path) ?? fallbackScreenSize.width);
  const focused = groups.flatMap((group) => group.screens).find((placed) => placed.screen.path === focusedScreen);

  // Bring the focused screen into view. Repeat while its position settles, as
  // earlier screens report their sizes. A later slice replaces this with canvas focus.
  useEffect(() => {
    if (!focused) return;
    slots.current.get(focused.screen.path)?.scrollIntoView({ block: "center", inline: "center" });
  }, [focusRequest, focused?.screen.path, focused?.x, focused?.width]);

  return (
    <main className="canvas" aria-label="Canvas">
      {message && (
        <p className="canvas-message" role={message.alert ? "alert" : undefined}>
          {message.text}
        </p>
      )}
      {groups.map((group, index) => (
        <section key={group.page} className="page-group" aria-labelledby={`${labelId}-${index}`}>
          <p id={`${labelId}-${index}`} className="page-group-label" style={{ left: group.labelX, top: group.labelY }}>
            {pageTitle(group.page)}
          </p>
          {group.screens.map((placed) => (
            <div
              key={placed.screen.path}
              className="screen-slot"
              style={{ left: placed.x, top: placed.y, width: placed.width }}
              ref={(element) => {
                if (element) slots.current.set(placed.screen.path, element);
                else slots.current.delete(placed.screen.path);
              }}
            >
              <ScreenFrame
                path={placed.screen.path}
                revision={revision}
                focused={placed.screen.path === focusedScreen}
                onFrameSize={reportFrameSize}
              />
            </div>
          ))}
        </section>
      ))}
    </main>
  );
}
