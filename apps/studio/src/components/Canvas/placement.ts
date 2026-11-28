import { comparePaths, rootPagePath } from "@access-design/shared/pages";
import type { ScreenRecord } from "@access-design/shared/snapshot";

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
  page: string;
  labelX: number;
  labelY: number;
  screens: PlacedScreen[];
}

/** Derive positions from resolved widths; keep root-level screens last, matching navigation. */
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
