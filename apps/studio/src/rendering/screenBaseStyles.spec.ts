import { expect, test } from "vitest";
import { screenLinkFlashStrength } from "./screenBaseStyles";

const samples = Array.from({ length: 1001 }, (_, step) => screenLinkFlashStrength(step / 1000));

test("the flash starts and ends hidden, peaks at full strength twice, and dips to 80% between the peaks", () => {
  expect(screenLinkFlashStrength(0)).toBe(0);
  expect(screenLinkFlashStrength(1)).toBeCloseTo(0, 10);
  expect(screenLinkFlashStrength(0.3)).toBe(1);
  expect(screenLinkFlashStrength(0.45)).toBeCloseTo(0.8, 10);
  expect(screenLinkFlashStrength(0.6)).toBeCloseTo(1, 10);
  expect(Math.min(...samples.slice(300, 601))).toBeCloseTo(0.8, 5);
  expect(Math.max(...samples)).toBe(1);
});

test("the flash rises and falls steadily, without a sudden change of speed", () => {
  const speeds = samples.slice(1).map((value, index) => value - samples[index]!);
  for (const speed of speeds.slice(0, 300)) expect(speed).toBeGreaterThanOrEqual(0);
  for (const speed of speeds.slice(600)) expect(speed).toBeLessThanOrEqual(0);
  const speedChanges = speeds.slice(1).map((speed, index) => Math.abs(speed - speeds[index]!));
  expect(Math.max(...speedChanges)).toBeLessThan(0.0005);
});

test("the fades stay faint for longer: a quarter of the way into the fade in, the marks are still under 15%", () => {
  expect(screenLinkFlashStrength(0.075)).toBeLessThan(0.15);
  expect(screenLinkFlashStrength(1 - 0.1)).toBeLessThan(0.15);
});

test("progress outside 0 to 1 is clamped", () => {
  expect(screenLinkFlashStrength(-1)).toBe(0);
  expect(screenLinkFlashStrength(2)).toBeCloseTo(0, 10);
});
