import { resolvePageArrangement } from "@access-design/shared/screenArrangement";
import type { ScreenArrangement } from "@access-design/shared/screenMetadata";
import type { ScreenRecord } from "@access-design/shared/snapshot";
import type { GridCell } from "./placement";

export interface CanvasArrangement {
  /** The cell of every shown screen in its page's screen arrangement, keyed by screen path. */
  cells: ReadonlyMap<string, GridCell>;
  /** The arrangement problems of each screen that has any, keyed by screen path. */
  messages: ReadonlyMap<string, readonly string[]>;
}

const unarranged: ScreenArrangement = { diagnostics: [] };

/**
 * Resolve each page of the shown screens on its own. A screen without a known
 * arrangement, such as one that has not loaded, counts as one without metadata.
 */
export function arrangeScreens(
  screens: readonly ScreenRecord[],
  arrangements: ReadonlyMap<string, ScreenArrangement>,
): CanvasArrangement {
  const byPage = new Map<string, ScreenRecord[]>();
  for (const screen of screens) byPage.set(screen.page, [...(byPage.get(screen.page) ?? []), screen]);

  const cells = new Map<string, GridCell>();
  const messages = new Map<string, string[]>();
  const addMessage = (path: string, message: string): void => {
    messages.set(path, [...(messages.get(path) ?? []), message]);
  };
  for (const members of byPage.values()) {
    const page = resolvePageArrangement(
      members.map(({ path }) => ({ path, arrangement: arrangements.get(path) ?? unarranged })),
    );
    for (const [path, cell] of page.cells) cells.set(path, cell);
    for (const { path } of members) {
      for (const diagnostic of arrangements.get(path)?.diagnostics ?? []) addMessage(path, diagnostic.message);
    }
    for (const conflict of page.diagnostics) {
      for (const path of conflict.paths) addMessage(path, conflict.message);
    }
  }
  return { cells, messages };
}

export function recordArrangement(
  previous: ReadonlyMap<string, ScreenArrangement>,
  path: string,
  arrangement: ScreenArrangement | undefined,
): ReadonlyMap<string, ScreenArrangement> {
  if (arrangement) return new Map(previous).set(path, arrangement);
  if (!previous.has(path)) return previous;
  const next = new Map(previous);
  next.delete(path);
  return next;
}
