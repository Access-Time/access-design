import { expect, test } from "vitest";
import { placeScreens, singleRowCells, type PlacementInput } from "./placement";

// Rules: origin (40, 70), 90 px gap, a 33 px frame label above each screen body.
// `y` is the top of the label, so a row is (tallest body + 33) high.

function input(path: string, page: string, row: number, column: number, width: number, height: number): PlacementInput {
  return { screen: { path, page }, width, height, cell: { row, column } };
}

function positions(inputs: readonly PlacementInput[]) {
  return placeScreens(inputs).flatMap((group) =>
    group.screens.map((placed) => [placed.screen.path, placed.x, placed.y, placed.width, placed.height]),
  );
}

test("row 0 with sequential columns keeps the single row, with pages sorted and root last", () => {
  const inputs = [
    input("screens/root.html", "", 0, 0, 300, 500),
    input("screens/b/z.html", "b", 0, 0, 300, 500),
    input("screens/a/2.html", "a", 0, 1, 300, 600),
    input("screens/a/1.html", "a", 0, 0, 200, 400),
  ];
  expect(placeScreens(inputs).map((group) => group.page)).toEqual(["a", "b", ""]);
  expect(positions(inputs)).toEqual([
    ["screens/a/1.html", 40, 70, 200, 400],
    ["screens/a/2.html", 330, 70, 300, 600],
    ["screens/b/z.html", 720, 70, 300, 500],
    ["screens/root.html", 1110, 70, 300, 500],
  ]);
});

test("columns share their widest screen and rows their tallest screen plus the label", () => {
  // Column 0 is 250 wide (c), so column 1 starts at 40 + 250 + 90 = 380.
  // Row 0 is 400 + 33 = 433 high (a), so row 1 starts at 70 + 433 + 90 = 593.
  const inputs = [
    input("screens/p/a.html", "p", 0, 0, 200, 400),
    input("screens/p/b.html", "p", 0, 1, 300, 300),
    input("screens/p/c.html", "p", 1, 0, 250, 100),
    input("screens/p/d.html", "p", 1, 1, 100, 200),
  ];
  expect(positions(inputs)).toEqual([
    ["screens/p/a.html", 40, 70, 200, 400],
    ["screens/p/b.html", 380, 70, 300, 300],
    ["screens/p/c.html", 40, 593, 250, 100],
    ["screens/p/d.html", 380, 593, 100, 200],
  ]);
});

test("negative, zero, and sparse indices pack in numeric order with no space for absent indices", () => {
  // Columns -3 (120 wide), 2 (200), 10 (100): x = 40, 40 + 120 + 90 = 250, 250 + 200 + 90 = 540.
  // Rows -5 (100 + 33), 0 (300 + 33), 7: y = 70, 70 + 133 + 90 = 293, 293 + 333 + 90 = 716.
  const inputs = [
    input("screens/q/a.html", "q", -5, 10, 100, 100),
    input("screens/q/b.html", "q", -5, -3, 120, 50),
    input("screens/q/c.html", "q", 0, 2, 200, 300),
    input("screens/q/d.html", "q", 7, -3, 80, 60),
  ];
  expect(positions(inputs)).toEqual([
    ["screens/q/a.html", 540, 70, 100, 100],
    ["screens/q/b.html", 40, 70, 120, 50],
    ["screens/q/c.html", 250, 293, 200, 300],
    ["screens/q/d.html", 40, 716, 80, 60],
  ]);
});

test("page areas sit side by side after each page's complete grid, with page-local rows", () => {
  // Page a: column 0 is 300 wide (a/2 in row 1), column 1 is 50: the area ends at 40 + 300 + 90 + 50 = 480.
  // Page b starts at 480 + 90 = 570. Its only row is 3, which is its first occupied row, so y = 70.
  // Root-level screens come last: page b ends at 570 + 150 = 720, so the root page starts at 810.
  const inputs = [
    input("screens/top.html", "", 0, 0, 100, 100),
    input("screens/b/1.html", "b", 3, 0, 150, 900),
    input("screens/a/1.html", "a", 0, 0, 100, 100),
    input("screens/a/2.html", "a", 1, 0, 300, 100),
    input("screens/a/3.html", "a", 0, 1, 50, 50),
  ];
  expect(positions(inputs)).toEqual([
    ["screens/a/1.html", 40, 70, 100, 100],
    ["screens/a/2.html", 40, 293, 300, 100],
    ["screens/a/3.html", 430, 70, 50, 50],
    ["screens/b/1.html", 570, 70, 150, 900],
    ["screens/top.html", 810, 70, 100, 100],
  ]);

  const boxes = placeScreens(inputs).flatMap((group) => group.screens);
  for (const one of boxes) {
    for (const other of boxes) {
      if (one === other) continue;
      const apart =
        one.x + one.width <= other.x || other.x + other.width <= one.x ||
        one.y + one.height + 33 <= other.y || other.y + other.height + 33 <= one.y;
      expect(apart, `${one.screen.path} overlaps ${other.screen.path}`).toBe(true);
    }
  }
});

test("empty input places nothing", () => {
  expect(placeScreens([])).toEqual([]);
});

test("single-row cells use row 0 and each screen's index in its page's path order", () => {
  const cells = singleRowCells([
    { path: "screens/b/z.html", page: "b" },
    { path: "screens/a/2.html", page: "a" },
    { path: "screens/root.html", page: "" },
    { path: "screens/a/10.html", page: "a" },
    { path: "screens/a/1.html", page: "a" },
  ]);
  expect(Object.fromEntries(cells)).toEqual({
    "screens/a/1.html": { row: 0, column: 0 },
    "screens/a/10.html": { row: 0, column: 1 },
    "screens/a/2.html": { row: 0, column: 2 },
    "screens/b/z.html": { row: 0, column: 0 },
    "screens/root.html": { row: 0, column: 0 },
  });
  expect(singleRowCells([]).size).toBe(0);
});
