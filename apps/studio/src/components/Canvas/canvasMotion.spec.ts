import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { createCanvasMotion, motionIdleMs } from "./canvasMotion";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

test("starts moving on the first step and stops once the steps pause", () => {
  const setMoving = vi.fn();
  const motion = createCanvasMotion(setMoving);
  motion.step();
  motion.step();
  expect(setMoving.mock.calls).toEqual([[true]]);
  vi.advanceTimersByTime(motionIdleMs - 1);
  motion.step();
  vi.advanceTimersByTime(motionIdleMs - 1);
  expect(setMoving.mock.calls).toEqual([[true]]);
  vi.advanceTimersByTime(1);
  expect(setMoving.mock.calls).toEqual([[true], [false]]);
  motion.step();
  expect(setMoving.mock.calls).toEqual([[true], [false], [true]]);
});

test("stopping ends a motion at once and cancels its timer", () => {
  const setMoving = vi.fn();
  const motion = createCanvasMotion(setMoving);
  motion.stop();
  expect(setMoving).not.toHaveBeenCalled();
  motion.step();
  motion.stop();
  vi.runAllTimers();
  expect(setMoving.mock.calls).toEqual([[true], [false]]);
});
