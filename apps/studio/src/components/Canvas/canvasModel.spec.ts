import { expect, test } from "vitest";
import { createViewRequests, collectFrameBounds, keyboardMovement, requestedView, updateFrameSizes } from "./canvasModel";
import { placeScreens } from "./placement";
const screen = { path: "screens/a.html", page: "" };

test("records final sizes, preserves identity for repeats, and withdraws unmounted sizes", () => {
  const empty = new Map();
  expect(updateFrameSizes(empty, "a")).toBe(empty);
  const sized = updateFrameSizes(empty, "a", { width: 300, height: 400 });
  expect(empty.size).toBe(0);
  expect(updateFrameSizes(sized, "a", { width: 300, height: 400 })).toBe(sized);
  expect(updateFrameSizes(sized, "a", { width: 301, height: 400 }).get("a")?.width).toBe(301);
  expect(updateFrameSizes(sized, "a").size).toBe(0);
});

test("waits for every final size before producing bounds", () => {
  const groups = placeScreens([{ screen, width: 300, height: 400, cell: { row: 0, column: 0 } }]);
  expect(collectFrameBounds(groups, new Map())).toBeUndefined();
  expect(collectFrameBounds([], new Map())?.size).toBe(0);
  expect(collectFrameBounds(groups, new Map([[screen.path, { width: 300, height: 400 }]]))?.get(screen.path)).toEqual({ x: 40, y: 70, width: 300, height: 400 });
});

test("view requests fit, focus only existing screens, and ignore empty fits", () => {
  const bounds = new Map([[screen.path, { x: 40, y: 70, width: 300, height: 400 }]]);
  const viewport = { width: 1000, height: 800 };
  expect(requestedView({ id: 0, kind: "focus", path: screen.path }, bounds, viewport, false)).toEqual({ x: 310, y: 113.5, zoom: 1 });
  expect(requestedView({ id: 1, kind: "focus", path: "missing" }, bounds, viewport, true)).toBeUndefined();
  expect(requestedView({ id: 2, kind: "fit" }, new Map(), viewport, true)).toBeUndefined();
  expect(requestedView({ id: 3, kind: "fit" }, bounds, viewport, true)?.zoom).toBe(1);
});

test("maps keyboard arrows to viewport movements", () => {
  expect(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].map(keyboardMovement)).toEqual([[40, 0], [-40, 0], [0, 40], [0, -40]]);
  expect(keyboardMovement("Escape")).toBeUndefined();
});

test("requests wait for populated final bounds and do not repeat after resize or size edits", () => {
  const apply = createViewRequests();
  const request = { id: 0, kind: "fit" } satisfies Parameters<typeof apply>[0];
  const viewport = () => ({ width: 1000, height: 800 });
  const bounds = new Map([["a", { x: 0, y: 0, width: 300, height: 400 }]]);
  expect(apply(request, undefined, viewport, true)).toBeUndefined();
  expect(apply(request, new Map(), viewport, true)).toBeUndefined();
  expect(apply(request, bounds, viewport, true)).toBeDefined();
  expect(apply(request, bounds, viewport, false)).toBeUndefined();
  expect(apply({ id: 1, kind: "fit" }, bounds, viewport, false)).toBeDefined();
});
