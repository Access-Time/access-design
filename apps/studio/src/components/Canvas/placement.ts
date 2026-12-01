import { comparePaths, rootPagePath } from "@access-design/shared/pages";
import type { ScreenCell } from "@access-design/shared/screenArrangement";
import type { ScreenRecord } from "@access-design/shared/snapshot";
import { frameHeadHeight } from "./view";

export const placementSpacing = { originX: 40, originY: 70, gap: 90 } as const;

export interface PlacementInput {
  screen: ScreenRecord;
  width: number;
  /** Body height, without the frame label. */
  height: number;
  /** The screen's resolved cell in its page's screen arrangement. */
  cell: ScreenCell;
}

export interface PlacedScreen {
  screen: ScreenRecord;
  /** Left edge of the screen, including its label. */
  x: number;
  /** Top edge of the screen, including its label. */
  y: number;
  width: number;
  /** Body height, without the frame label. */
  height: number;
}

export interface PlacedGroup {
  page: string;
  screens: PlacedScreen[];
}

/** Derive positions from resolved sizes; keep root-level screens last, matching navigation. */
export function placeScreens(inputs: readonly PlacementInput[]): PlacedGroup[] {
  const byPage = new Map<string, PlacementInput[]>();
  for (const entry of [...inputs].sort((a, b) => comparePaths(a.screen.path, b.screen.path))) {
    const members = byPage.get(entry.screen.page) ?? [];
    members.push(entry);
    byPage.set(entry.screen.page, members);
  }
  const pages = [...byPage.keys()].sort(comparePagesRootLast);

  const { originX, originY, gap } = placementSpacing;
  let left = originX;
  return pages.map((page) => {
    const members = byPage.get(page) ?? [];
    const columns = tracks(members.map((entry) => [entry.cell.column, entry.width]), left);
    const rows = tracks(members.map((entry) => [entry.cell.row, entry.height + frameHeadHeight]), originY);
    left = columns.end + gap;
    return {
      page,
      screens: members.map(({ screen, width, height, cell }) => ({
        screen,
        x: columns.start(cell.column),
        y: rows.start(cell.row),
        width,
        height,
      })),
    };
  });
}

/**
 * Lay out occupied indices in numeric order from `origin`. Each track is as
 * large as its largest member; absent indices take no space.
 */
function tracks(members: readonly (readonly [index: number, size: number])[], origin: number) {
  const sizes = new Map<number, number>();
  for (const [index, size] of members) sizes.set(index, Math.max(size, sizes.get(index) ?? 0));
  const starts = new Map<number, number>();
  let next = origin;
  for (const index of [...sizes.keys()].sort((a, b) => a - b)) {
    starts.set(index, next);
    next += (sizes.get(index) ?? 0) + placementSpacing.gap;
  }
  return {
    start: (index: number) => starts.get(index) ?? origin,
    /** Far edge of the last track. */
    end: next - placementSpacing.gap,
  };
}

function comparePagesRootLast(a: string, b: string): number {
  if (a === rootPagePath || b === rootPagePath) return Number(a === rootPagePath) - Number(b === rootPagePath);
  return comparePaths(a, b);
}
