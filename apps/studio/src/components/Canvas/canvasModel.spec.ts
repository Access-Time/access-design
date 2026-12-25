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
  expect(requestedView({ kind: "focus", path: screen.path }, bounds, viewport, "none")).toEqual({ x: 310, y: 113.5, zoom: 1 });
  expect(requestedView({ kind: "focus", path: "missing" }, bounds, viewport, "studio")).toBeUndefined();
  expect(requestedView({ kind: "fit" }, new Map(), viewport, "studio")).toBeUndefined();
  expect(requestedView({ kind: "fit" }, bounds, viewport, "studio")?.zoom).toBe(1);
});

test("maps keyboard arrows to viewport movements", () => {
  expect(["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].map(keyboardMovement)).toEqual([[40, 0], [-40, 0], [0, 40], [0, -40]]);
  expect(keyboardMovement("Escape")).toBeUndefined();
});

test("requests wait for populated final bounds and do not repeat after resize or size edits", () => {
  const requests = createViewRequests();
  const request = { id: 0, kind: "fit" } satisfies Parameters<typeof requests.apply>[0];
  const viewport = () => ({ width: 1000, height: 800 });
  const bounds = new Map([["a", { x: 0, y: 0, width: 300, height: 400 }]]);
  expect(requests.apply(request, undefined, viewport, "studio")).toBeUndefined();
  expect(requests.apply(request, new Map(), viewport, "studio")).toBeUndefined();
  expect(requests.apply(request, bounds, viewport, "studio")).toBeDefined();
  expect(requests.apply(request, bounds, viewport, "none")).toBeUndefined();
  expect(requests.apply({ id: 1, kind: "fit" }, bounds, viewport, "none")).toBeDefined();
});

test("a canvas size change applies the last fit again at the new size", () => {
  const requests = createViewRequests();
  const bounds = new Map([["a", { x: 0, y: 0, width: 300, height: 400 }]]);
  const wide = { width: 1000, height: 800 };
  const narrow = { width: 600, height: 800 };
  expect(requests.resize(bounds, narrow, "none")).toBeUndefined();
  expect(requests.apply({ id: 0, kind: "fit" }, bounds, () => wide, "none")).toEqual({ x: 350, y: 201, zoom: 1 });
  expect(requests.resize(bounds, wide, "none")).toBeUndefined();
  expect(requests.resize(bounds, narrow, "none")).toEqual({ x: 150, y: 201, zoom: 1 });
  expect(requests.resize(bounds, narrow, "none")).toBeUndefined();
});

test("a canvas size change keeps a focused screen focused until Fit", () => {
  const requests = createViewRequests();
  const bounds = new Map([
    ["a", { x: 0, y: 0, width: 300, height: 400 }],
    ["b", { x: 400, y: 0, width: 300, height: 400 }],
  ]);
  const wide = { width: 1000, height: 800 };
  const narrow = { width: 600, height: 800 };
  expect(requests.apply({ id: 0, kind: "focus", path: "b" }, bounds, () => wide, "none")).toEqual({ x: -50, y: 183.5, zoom: 1 });
  expect(requests.resize(bounds, narrow, "none")).toEqual({ x: -250, y: 183.5, zoom: 1 });
  expect(requests.fit(bounds, narrow, "none")).toEqual({ x: 50, y: 257.8571428571429, zoom: 0.7142857142857143 });
  expect(requests.resize(bounds, wide, "none")).toEqual({ x: 150, y: 201, zoom: 1 });
});

test("a canvas size change waits while a shown screen has no final size", () => {
  const requests = createViewRequests();
  const bounds = new Map([["a", { x: 0, y: 0, width: 300, height: 400 }]]);
  requests.apply({ id: 0, kind: "fit" }, bounds, () => ({ width: 1000, height: 800 }), "none");
  expect(requests.resize(undefined, { width: 600, height: 800 }, "none")).toBeUndefined();
  expect(requests.resize(bounds, { width: 600, height: 800 }, "none")).toEqual({ x: 150, y: 201, zoom: 1 });
  expect(requests.fit(undefined, { width: 600, height: 800 }, "none")).toBeUndefined();
});

test("opening or closing the Pages panel keeps the view, and a later size change uses the new panel space", () => {
  const requests = createViewRequests();
  const bounds = new Map([["a", { x: 0, y: 0, width: 300, height: 400 }]]);
  const viewport = { width: 1000, height: 800 };
  expect(requests.apply({ id: 0, kind: "fit" }, bounds, () => viewport, "none")).toEqual({ x: 350, y: 201, zoom: 1 });
  expect(requests.resize(bounds, viewport, "embedded")).toBeUndefined();
  // At 1100 wide the export panel takes 252 px, so the 798 px wide area centres the 300 px frame at 252 + 249.
  expect(requests.resize(bounds, { width: 1100, height: 800 }, "embedded")).toEqual({ x: 501, y: 201, zoom: 1 });
});
