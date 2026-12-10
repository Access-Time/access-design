import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { flashScreenLinksAttribute, screenLinkFlashDuration } from "../../rendering/screenBaseStyles";
import { createScreenLinkFlash } from "./screenLinkFlash";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

function fakeWorld() {
  const attributes = new Map<string, string>();
  return {
    attributes,
    setAttribute: (name: string, value: string) => void attributes.set(name, value),
    removeAttribute: (name: string) => void attributes.delete(name),
  };
}

test("a flash marks the world until the flash ends", () => {
  const world = fakeWorld();
  createScreenLinkFlash(world).flash();
  expect(world.attributes.has(flashScreenLinksAttribute)).toBe(true);
  vi.advanceTimersByTime(screenLinkFlashDuration - 1);
  expect(world.attributes.has(flashScreenLinksAttribute)).toBe(true);
  vi.advanceTimersByTime(1);
  expect(world.attributes.has(flashScreenLinksAttribute)).toBe(false);
});

test("a new flash restarts the marks with a new value and a full duration", () => {
  const world = fakeWorld();
  const flash = createScreenLinkFlash(world);
  flash.flash();
  const first = world.attributes.get(flashScreenLinksAttribute);
  vi.advanceTimersByTime(screenLinkFlashDuration - 100);
  flash.flash();
  // A changed value starts the CSS animation again.
  expect(world.attributes.get(flashScreenLinksAttribute)).not.toBe(first);
  vi.advanceTimersByTime(screenLinkFlashDuration - 1);
  expect(world.attributes.has(flashScreenLinksAttribute)).toBe(true);
  vi.advanceTimersByTime(1);
  expect(world.attributes.has(flashScreenLinksAttribute)).toBe(false);
  flash.flash();
  expect(world.attributes.get(flashScreenLinksAttribute)).toBe(first);
});

test("stop removes the marks and cancels the end of the flash", () => {
  const world = fakeWorld();
  const flash = createScreenLinkFlash(world);
  flash.flash();
  flash.stop();
  expect(world.attributes.has(flashScreenLinksAttribute)).toBe(false);
  expect(vi.getTimerCount()).toBe(0);
});
