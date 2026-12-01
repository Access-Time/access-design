import { resolvePageArrangement, type ScreenCell } from "@access-design/shared/screenArrangement";
import type { ArrangementMetadata } from "@access-design/shared/screenMetadata";
import type { ScreenRecord } from "@access-design/shared/snapshot";

export interface ArrangedScreen {
  screen: ScreenRecord;
  /** The screen's cell in its page's screen arrangement. */
  cell: ScreenCell;
}

export interface CanvasArrangement {
  /** Every shown screen with its cell, in the order of the given screens. */
  screens: readonly ArrangedScreen[];
  /** The arrangement problems of each screen that has any, keyed by screen path. */
  messages: ReadonlyMap<string, readonly string[]>;
}

const noArrangementMetadata: ArrangementMetadata = { diagnostics: [] };

/**
 * Resolve each page of the shown screens on its own. A screen without known
 * arrangement metadata, such as one that has not loaded, counts as one without metadata.
 */
export function arrangeScreens(
  screens: readonly ScreenRecord[],
  arrangementMetadata: ReadonlyMap<string, ArrangementMetadata>,
): CanvasArrangement {
  const byPage = new Map<string, ScreenRecord[]>();
  for (const screen of screens) byPage.set(screen.page, [...(byPage.get(screen.page) ?? []), screen]);

  const cells = new Map<string, ScreenCell>();
  const messages = new Map<string, string[]>();
  const addMessage = (path: string, message: string): void => {
    messages.set(path, [...(messages.get(path) ?? []), message]);
  };
  for (const members of byPage.values()) {
    const page = resolvePageArrangement(
      members.map(({ path }) => ({ path, arrangementMetadata: arrangementMetadata.get(path) ?? noArrangementMetadata })),
    );
    for (const [path, cell] of page.cells) cells.set(path, cell);
    for (const { path } of members) {
      for (const diagnostic of arrangementMetadata.get(path)?.diagnostics ?? []) addMessage(path, diagnostic.message);
    }
    for (const conflict of page.diagnostics) {
      for (const path of conflict.paths) addMessage(path, conflict.message);
    }
  }
  return {
    screens: screens.map((screen) => {
      const cell = cells.get(screen.path);
      if (!cell) throw new Error(`The screen arrangement has no cell for ${screen.path}.`);
      return { screen, cell };
    }),
    messages,
  };
}

export function recordArrangementMetadata(
  previous: ReadonlyMap<string, ArrangementMetadata>,
  path: string,
  metadata: ArrangementMetadata | undefined,
): ReadonlyMap<string, ArrangementMetadata> {
  if (metadata) return new Map(previous).set(path, metadata);
  if (!previous.has(path)) return previous;
  const next = new Map(previous);
  next.delete(path);
  return next;
}
