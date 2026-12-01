import { expect, test } from "vitest";
import type { ArrangementMetadataDiagnostic, ArrangementMetadata } from "@access-design/shared/screenMetadata";
import { arrangeScreens, recordArrangementMetadata, type CanvasArrangement } from "./arrangement";

const noArrangementMetadata: ArrangementMetadata = { diagnostics: [] };
const at = (row: number | undefined, column: number | undefined): ArrangementMetadata => ({
  ...(row === undefined ? {} : { row }),
  ...(column === undefined ? {} : { column }),
  diagnostics: [],
});
const cellsOf = ({ screens }: CanvasArrangement) =>
  Object.fromEntries(screens.map(({ screen, cell }) => [screen.path, cell]));
const invalidRow: ArrangementMetadataDiagnostic = {
  code: "invalid-arrangement-metadata",
  axis: "row",
  metadataName: "access-design-row",
  values: ["1.5"],
  message: 'access-design-row has the value "1.5".',
};

test("screens without arrangement metadata keep one row per page in path order", () => {
  const arranged = arrangeScreens(
    [
      { path: "screens/b/z.html", page: "b" },
      { path: "screens/a/2.html", page: "a" },
      { path: "screens/root.html", page: "" },
      { path: "screens/a/10.html", page: "a" },
      { path: "screens/a/1.html", page: "a" },
    ],
    // A screen that has not reported yet counts as one without metadata.
    new Map([["screens/a/2.html", noArrangementMetadata]]),
  );
  expect(cellsOf(arranged)).toEqual({
    "screens/a/1.html": { row: 0, column: 0 },
    "screens/a/10.html": { row: 0, column: 1 },
    "screens/a/2.html": { row: 0, column: 2 },
    "screens/b/z.html": { row: 0, column: 0 },
    "screens/root.html": { row: 0, column: 0 },
  });
  // Screens keep the given order, so the caller can pair each with its own frame size.
  expect(arranged.screens.map(({ screen }) => screen.path)).toEqual([
    "screens/b/z.html",
    "screens/a/2.html",
    "screens/root.html",
    "screens/a/10.html",
    "screens/a/1.html",
  ]);
  expect(arranged.messages.size).toBe(0);
  expect(arrangeScreens([], new Map()).screens).toEqual([]);
});

test("each page resolves its own cells, whichever other pages are shown", () => {
  const parent = [
    { path: "screens/flow/a.html", page: "flow" },
    { path: "screens/flow/b.html", page: "flow" },
  ];
  const nested = [
    { path: "screens/flow/mobile/a.html", page: "flow/mobile" },
    { path: "screens/flow/mobile/b.html", page: "flow/mobile" },
  ];
  const arrangementMetadata = new Map([
    ["screens/flow/a.html", at(undefined, undefined)],
    ["screens/flow/b.html", at(undefined, 0)],
    // The same cell in another page is not a conflict.
    ["screens/flow/mobile/a.html", at(0, 0)],
    ["screens/flow/mobile/b.html", at(-2, undefined)],
  ]);
  const together = arrangeScreens([...nested, ...parent], arrangementMetadata);
  expect(cellsOf(together)).toEqual({
    "screens/flow/a.html": { row: 0, column: 1 },
    "screens/flow/b.html": { row: 0, column: 0 },
    "screens/flow/mobile/a.html": { row: 0, column: 0 },
    "screens/flow/mobile/b.html": { row: -2, column: 0 },
  });
  expect(together.messages.size).toBe(0);
  expect(cellsOf(arrangeScreens(nested, arrangementMetadata))).toEqual({
    "screens/flow/mobile/a.html": { row: 0, column: 0 },
    "screens/flow/mobile/b.html": { row: -2, column: 0 },
  });
});

test("screens with arrangement errors get automatic row 0 cells and their own messages", () => {
  const screens = [
    { path: "screens/p/a.html", page: "p" },
    { path: "screens/p/b.html", page: "p" },
    { path: "screens/p/c.html", page: "p" },
    { path: "screens/p/d.html", page: "p" },
  ];
  const arranged = arrangeScreens(
    screens,
    new Map([
      ["screens/p/a.html", at(3, 1)],
      ["screens/p/b.html", at(3, 1)],
      ["screens/p/c.html", { column: 0, diagnostics: [invalidRow] }],
      ["screens/p/d.html", at(3, 0)],
    ]),
  );
  // a and b conflict, c is invalid: all three fill row 0 in path order. d keeps its cell.
  expect(cellsOf(arranged)).toEqual({
    "screens/p/a.html": { row: 0, column: 0 },
    "screens/p/b.html": { row: 0, column: 1 },
    "screens/p/c.html": { row: 0, column: 2 },
    "screens/p/d.html": { row: 3, column: 0 },
  });
  const conflict =
    "Row 3, column 1 is declared by 2 screens: screens/p/a.html, screens/p/b.html. Give each screen its own cell.";
  expect(Object.fromEntries(arranged.messages)).toEqual({
    "screens/p/a.html": [conflict],
    "screens/p/b.html": [conflict],
    "screens/p/c.html": [invalidRow.message],
  });
});

test("recording arrangement metadata adds, replaces, and withdraws it without changing the earlier map", () => {
  const empty = new Map<string, ArrangementMetadata>();
  const recorded = recordArrangementMetadata(empty, "a", at(1, 2));
  expect(empty.size).toBe(0);
  expect(recorded.get("a")).toEqual(at(1, 2));
  expect(recordArrangementMetadata(recorded, "a", at(0, 0)).get("a")).toEqual(at(0, 0));
  expect(recordArrangementMetadata(recorded, "a", undefined).has("a")).toBe(false);
  expect(recordArrangementMetadata(empty, "missing", undefined)).toBe(empty);
});
