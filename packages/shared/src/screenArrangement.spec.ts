import { expect, test } from "vitest";
import { resolvePageArrangement, type ArrangementScreen } from "./screenArrangement.js";
import type { ScreenArrangement } from "./screenMetadata.js";

function screen(path: string, arrangement: Partial<ScreenArrangement> = {}): ArrangementScreen {
  return { path, arrangement: { diagnostics: [], ...arrangement } };
}

function cellsOf(screens: ArrangementScreen[]): Record<string, string> {
  const { cells } = resolvePageArrangement(screens);
  return Object.fromEntries([...cells].map(([path, cell]) => [path, `${cell.row},${cell.column}`]));
}

test("places a page without arrangement metadata in row 0 in file-path order", () => {
  expect(cellsOf([screen("screens/c.html"), screen("screens/a.html"), screen("screens/b.html")])).toStrictEqual({
    "screens/a.html": "0,0",
    "screens/b.html": "0,1",
    "screens/c.html": "0,2",
  });
  expect(resolvePageArrangement([])).toStrictEqual({ cells: new Map(), diagnostics: [] });
});

test("gives row-only screens automatic columns in their own row, starting at 0", () => {
  expect(cellsOf([
    screen("screens/a.html"),
    screen("screens/b.html", { row: -1 }),
    screen("screens/c.html", { row: 2 }),
    screen("screens/d.html", { row: -1 }),
    screen("screens/e.html", { row: 0 }),
  ])).toStrictEqual({
    "screens/a.html": "0,0",
    "screens/b.html": "-1,0",
    "screens/c.html": "2,0",
    "screens/d.html": "-1,1",
    "screens/e.html": "0,1",
  });
});

test("reserves explicit cells, including column-only cells in row 0, before automatic columns", () => {
  expect(cellsOf([
    screen("screens/a.html"),
    screen("screens/b.html"),
    screen("screens/c.html"),
    screen("screens/z-first.html", { column: 0 }),
    screen("screens/y-third.html", { row: 0, column: 2 }),
    screen("screens/x-left.html", { column: -4 }),
    screen("screens/w-far.html", { row: 0, column: 40 }),
    screen("screens/v-other-row.html", { row: 1, column: 1 }),
    screen("screens/u-other-row.html", { row: 1 }),
  ])).toStrictEqual({
    "screens/a.html": "0,1",
    "screens/b.html": "0,3",
    "screens/c.html": "0,4",
    "screens/u-other-row.html": "1,0",
    "screens/v-other-row.html": "1,1",
    "screens/w-far.html": "0,40",
    "screens/x-left.html": "0,-4",
    "screens/y-third.html": "0,2",
    "screens/z-first.html": "0,0",
  });
});

test("orders automatic screens by file path, not input order or locale", () => {
  expect(cellsOf([
    screen("screens/b/a.html"),
    screen("screens/B.html"),
    screen("screens/a-b.html"),
    screen("screens/a.html"),
  ])).toStrictEqual({
    "screens/B.html": "0,0",
    "screens/a-b.html": "0,1",
    "screens/a.html": "0,2",
    "screens/b/a.html": "0,3",
  });
});

test("reports a repeated explicit cell as one conflict and places every involved screen automatically", () => {
  const screens = [
    screen("screens/c.html", { row: 0, column: 1 }),
    screen("screens/a.html", { column: 1 }),
    screen("screens/b.html", { row: 0, column: 1 }),
    screen("screens/d.html", { row: 0, column: 0 }),
    screen("screens/e.html", { row: -1, column: 1 }),
  ];
  expect(resolvePageArrangement(screens).diagnostics).toStrictEqual([{
    code: "conflicting-arrangement-cell",
    cell: { row: 0, column: 1 },
    paths: ["screens/a.html", "screens/b.html", "screens/c.html"],
    message: "Row 0, column 1 is declared by 3 screens: screens/a.html, screens/b.html, screens/c.html. Give each screen its own cell.",
  }]);
  expect(cellsOf(screens)).toStrictEqual({
    "screens/a.html": "0,1",
    "screens/b.html": "0,2",
    "screens/c.html": "0,3",
    "screens/d.html": "0,0",
    "screens/e.html": "-1,1",
  });
});

test("allows equal cells in different pages", () => {
  expect(resolvePageArrangement([screen("screens/one/a.html", { row: 1, column: 1 })]).diagnostics).toStrictEqual([]);
  expect(resolvePageArrangement([screen("screens/two/a.html", { row: 1, column: 1 })]).diagnostics).toStrictEqual([]);
});

test("places screens with arrangement errors in row 0 without either value", () => {
  const invalidColumn = {
    code: "invalid-arrangement-metadata" as const,
    axis: "column" as const,
    metadataName: "access-design-column",
    values: ["1.5"],
    message: "invalid",
  };
  const screens = [
    screen("screens/a.html", { row: 0, column: 0 }),
    screen("screens/b.html", { row: 3, diagnostics: [invalidColumn] }),
    screen("screens/c.html"),
  ];
  expect(resolvePageArrangement(screens).diagnostics).toStrictEqual([]);
  expect(cellsOf(screens)).toStrictEqual({
    "screens/a.html": "0,0",
    "screens/b.html": "0,1",
    "screens/c.html": "0,2",
  });
});
