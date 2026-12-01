import { comparePaths } from "./pages.js";
import type { ArrangementMetadata } from "./screenMetadata.js";

export interface ArrangementScreen {
  path: string;
  arrangementMetadata: ArrangementMetadata;
}

export interface ScreenCell {
  row: number;
  column: number;
}

export interface PageArrangement {
  /** The resolved cell of every screen, keyed by screen path. */
  cells: ReadonlyMap<string, ScreenCell>;
  diagnostics: ArrangementConflictDiagnostic[];
}

export interface ArrangementConflictDiagnostic {
  code: "conflicting-arrangement-cell";
  cell: ScreenCell;
  /** Every screen that declares the cell, in file-path order. */
  paths: string[];
  message: string;
}

/**
 * Resolve the screens of one page. An omitted row is row 0. Explicit cells are
 * reserved first. Then each row gives its remaining screens the lowest free
 * columns from 0 upward, in file-path order.
 *
 * A screen with an arrangement metadata diagnostic, or one of several screens
 * that declare the same cell, ignores both of its values. It is placed in row 0
 * at an automatic column, so no screen wins a conflict.
 */
export function resolvePageArrangement(screens: readonly ArrangementScreen[]): PageArrangement {
  const cells = new Map<string, ScreenCell>();
  const ordered = [...screens].sort((a, b) => comparePaths(a.path, b.path));
  const claims = new Map<string, { cell: ScreenCell; paths: string[] }>();
  const automatic: { path: string; row: number }[] = [];
  for (const { path, arrangementMetadata: metadata } of ordered) {
    if (metadata.diagnostics.length > 0) {
      automatic.push({ path, row: 0 });
      continue;
    }
    const row = metadata.row ?? 0;
    if (metadata.column === undefined) {
      automatic.push({ path, row });
      continue;
    }
    const cell = { row, column: metadata.column };
    const claim = claims.get(cellKey(row, cell.column));
    if (claim) claim.paths.push(path);
    else claims.set(cellKey(row, cell.column), { cell, paths: [path] });
  }
  const occupied = new Set<string>();
  const diagnostics: ArrangementConflictDiagnostic[] = [];
  for (const [key, { cell, paths }] of claims) {
    const [only, ...others] = paths;
    if (only !== undefined && others.length === 0) {
      cells.set(only, cell);
      occupied.add(key);
      continue;
    }
    diagnostics.push(conflict(cell, paths));
    for (const path of paths) automatic.push({ path, row: 0 });
  }
  automatic.sort((a, b) => comparePaths(a.path, b.path));
  const nextColumn = new Map<number, number>();
  for (const { path, row } of automatic) {
    let column = nextColumn.get(row) ?? 0;
    while (occupied.has(cellKey(row, column))) column += 1;
    cells.set(path, { row, column });
    nextColumn.set(row, column + 1);
  }
  const inPathOrder = new Map<string, ScreenCell>();
  for (const { path } of ordered) {
    const cell = cells.get(path);
    if (cell) inPathOrder.set(path, cell);
  }
  return { cells: inPathOrder, diagnostics };
}

function conflict(cell: ScreenCell, paths: string[]): ArrangementConflictDiagnostic {
  return {
    code: "conflicting-arrangement-cell",
    cell,
    paths,
    message: `Row ${cell.row}, column ${cell.column} is declared by ${paths.length} screens: ${paths.join(", ")}. Give each screen its own cell.`,
  };
}

function cellKey(row: number, column: number): string {
  return `${row},${column}`;
}
