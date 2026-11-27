import { comparePaths, rootPagePath } from "../../../design/pages";
import type { ScreenRecord } from "../../../design/snapshot";

/**
 * Spacing of automatic placement, in canvas pixels. The values come from the
 * approved prototype: the first screen at (40, 70), 90 between screens, and
 * the page label 38 above the screen tops.
 */
export const placementSpacing = { originX: 40, originY: 70, gap: 90, labelOffset: 38 } as const;

export interface PlacedScreen {
  screen: ScreenRecord;
  /** Left edge of the screen, including its label. */
  x: number;
  /** Top edge of the screen, including its label. */
  y: number;
  width: number;
}

export interface PlacedGroup {
  /** The page whose direct screens form this group. */
  page: string;
  /** Position of the group label. */
  labelX: number;
  labelY: number;
  screens: PlacedScreen[];
}

/**
 * Places screens automatically. Positions are derived on every render and
 * never stored.
 *
 * - Screens are grouped by the page (folder) that holds them directly.
 * - Groups follow page tree order. Root-level screens come last, as they do
 *   in navigation.
 * - Within a group, screens follow path order.
 * - All screens share one row with tops aligned. Each screen starts one gap
 *   after the right edge of the previous one, within and between groups.
 *
 * `widthOf` gives each screen's resolved frame width.
 */
export function placeScreens(screens: readonly ScreenRecord[], widthOf: (screen: ScreenRecord) => number): PlacedGroup[] {
  const byPage = new Map<string, ScreenRecord[]>();
  for (const screen of [...screens].sort((a, b) => comparePaths(a.path, b.path))) {
    const members = byPage.get(screen.page) ?? [];
    members.push(screen);
    byPage.set(screen.page, members);
  }
  const pages = [...byPage.keys()].sort(comparePagesRootLast);

  const { originX, originY, gap, labelOffset } = placementSpacing;
  let x = originX;
  return pages.map((page) => {
    const group: PlacedGroup = { page, labelX: x, labelY: originY - labelOffset, screens: [] };
    for (const screen of byPage.get(page) ?? []) {
      const width = widthOf(screen);
      group.screens.push({ screen, x, y: originY, width });
      x += width + gap;
    }
    return group;
  });
}

function comparePagesRootLast(a: string, b: string): number {
  if (a === rootPagePath || b === rootPagePath) return Number(a === rootPagePath) - Number(b === rootPagePath);
  return comparePaths(a, b);
}
