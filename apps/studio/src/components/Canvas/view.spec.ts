import { expect, test } from "vitest";
import { panView, fitView, focusView, zoomView, zoomViewAt, zoomPercentage } from "./view";
const viewport = { width: 1000, height: 800 };

test("zoom clamps its limits and keeps the viewport centre anchored", () => {
  expect(zoomView({ x: 0, y: 0, zoom: 1 }, 2, viewport)).toEqual({ x: -500, y: -400, zoom: 2 });
  expect(zoomView({ x: 0, y: 0, zoom: 1 }, 100, viewport).zoom).toBe(2);
  expect(zoomView({ x: 0, y: 0, zoom: 1 }, 0.001, viewport).zoom).toBe(0.15);
  expect(zoomPercentage({ x: 0, y: 0, zoom: 0.654 })).toBe("65%");
});

test("zooming out from a fit below the minimum never zooms in", () => {
  const fitted = { x: 0, y: 0, zoom: 0.05 };
  expect(zoomView(fitted, 1 / 1.2, viewport)).toEqual(fitted);
  expect(zoomView(fitted, 1.2, viewport).zoom).toBeCloseTo(0.06, 10);
  expect(zoomView({ x: 0, y: 0, zoom: 0.16 }, 0.5, viewport).zoom).toBe(0.15);
});

test("fit handles empty input and includes headings without magnifying small screens", () => {
  expect(fitView([], viewport, "none")).toBeUndefined();
  expect(fitView([{ x: 0, y: 35, width: 200, height: 332 }], viewport, "none")).toEqual({ x: 400, y: 200, zoom: 1 });
  const fit = fitView([{ x: 0, y: 35, width: 2000, height: 332 }], viewport, "none");
  expect(fit?.zoom).toBe(0.45);
  expect(fit?.x).toBe(50);
});

test("focus reserves panel space and scales large frames to the available area", () => {
  const frame = { x: 0, y: 0, width: 1000, height: 467 };
  expect(focusView(frame, viewport, "studio")).toEqual({ x: 260, y: 227.5, zoom: 0.69 });
  expect(focusView(frame, viewport, "none")).toEqual({ x: 50, y: 175, zoom: 0.9 });
});

test("focus keeps the screen and its label in a short embedded viewport", () => {
  const frame = { x: 60, y: 100, width: 210, height: 567 };
  expect(focusView(frame, { width: 200, height: 240 }, "none")).toEqual({ x: 67, y: 40, zoom: 0.2 });
});

test("fit keeps the entire frame within a short embedded viewport", () => {
  expect(fitView([{ x: 0, y: 35, width: 200, height: 332 }], { width: 200, height: 240 }, "none"))
    .toEqual({ x: 70, y: 60, zoom: 0.3 });
});

test("pan applies signed viewport deltas without changing zoom or mutating the previous view", () => {
  const previous = { x: 10, y: -20, zoom: 0.65 };
  expect(panView(previous, 30, -40)).toEqual({ x: 40, y: -60, zoom: 0.65 });
  expect(panView(previous, -50, 60)).toEqual({ x: -40, y: 40, zoom: 0.65 });
  expect(panView(panView(previous, 30, -40), -10, 20)).toEqual({ x: 30, y: -40, zoom: 0.65 });
  expect(previous).toEqual({ x: 10, y: -20, zoom: 0.65 });
});

test("fit combines bounds from staggered frames", () => {
  expect(fitView([
    { x: -100, y: 135, width: 100, height: 100 },
    { x: 100, y: 35, width: 100, height: 100 },
    { x: 300, y: 235, width: 200, height: 100 },
    { x: 0, y: 335, width: 100, height: 232 },
  ], viewport, "none")).toEqual({ x: 300, y: 100, zoom: 1 });
});

test("an open export panel keeps screens beside it, even in a narrow embed", () => {
  const frame = { x: 0, y: 0, width: 390, height: 567 };
  // 1000 wide: the panel takes min(252, 480) = 252, so the area is 698 × 620 and the frame with its label is 390 × 600.
  expect(focusView(frame, viewport, "embedded")).toEqual({ x: 406, y: 100, zoom: 1 });
  // 300 wide: the panel takes 48% = 144, more than a third of the width.
  const narrow = focusView(frame, { width: 300, height: 800 }, "embedded");
  expect(narrow.x).toBeGreaterThanOrEqual(144);
  expect(narrow.x + frame.width * narrow.zoom).toBeLessThanOrEqual(300 - 50);
});

test("zoom at a point keeps the canvas point under it, within the zoom limits", () => {
  // Canvas point (100, 50) is at viewport point (200, 150) before and after.
  expect(zoomViewAt({ x: 100, y: 100, zoom: 1 }, 2, { x: 200, y: 150 })).toEqual({ x: 0, y: 50, zoom: 2 });
  expect(zoomViewAt({ x: 100, y: 100, zoom: 1 }, 0.5, { x: 200, y: 150 })).toEqual({ x: 150, y: 125, zoom: 0.5 });
  // The zoom stops at 2, so the view moves by a third of the distance to the point, not by all of it.
  expect(zoomViewAt({ x: 0, y: 0, zoom: 1.5 }, 2, { x: 300, y: 150 })).toEqual({ x: -100, y: -50, zoom: 2 });
  expect(zoomViewAt({ x: 0, y: 0, zoom: 1 }, 0.001, { x: 0, y: 0 })).toEqual({ x: 0, y: 0, zoom: 0.15 });
});
