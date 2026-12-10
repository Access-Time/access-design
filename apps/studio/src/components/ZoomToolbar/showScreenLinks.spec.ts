import { expect, test } from "vitest";
import type { PreferenceStorage } from "../../lib/preferenceStorage";
import { screenListsKey } from "../PagesPanel";
import { readShowScreenLinks, saveShowScreenLinks, showScreenLinksKey } from "./showScreenLinks";

function memoryStorage(initial: Record<string, string> = {}): PreferenceStorage & { items: Map<string, string> } {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  };
}

test("Show links is off by default", () => {
  expect(readShowScreenLinks(() => memoryStorage(), "key")).toBe(false);
});

test("a saved choice reads back, and turning it off removes the stored value", () => {
  const storage = memoryStorage();
  expect(saveShowScreenLinks(() => storage, "key", true)).toBe(true);
  expect(readShowScreenLinks(() => storage, "key")).toBe(true);
  expect(saveShowScreenLinks(() => storage, "key", false)).toBe(true);
  expect(readShowScreenLinks(() => storage, "key")).toBe(false);
  expect(storage.items.size).toBe(0);
});

test("other stored values read as off", () => {
  for (const value of ["", "false", "on", "1", "{}"]) {
    expect(readShowScreenLinks(() => memoryStorage({ key: value }), "key")).toBe(false);
  }
});

test("each design folder has its own key, apart from the screen list choices", () => {
  const entry = showScreenLinksKey(undefined, "/team/app/.design/index.html");
  expect(showScreenLinksKey(undefined, "/team/app/.design/")).toBe(entry);
  expect(showScreenLinksKey(undefined, "/team/other/.design/index.html")).not.toBe(entry);
  expect(showScreenLinksKey("a1", "/")).not.toBe(showScreenLinksKey("b2", "/"));
  expect(showScreenLinksKey("a1", "/")).not.toBe(screenListsKey("a1", "/"));
});

test("unavailable or failing storage reads as off and reports a failed save", () => {
  const unavailable = (): PreferenceStorage => {
    throw new DOMException("Access denied", "SecurityError");
  };
  expect(readShowScreenLinks(unavailable, "key")).toBe(false);
  expect(saveShowScreenLinks(unavailable, "key", true)).toBe(false);

  const full = { ...memoryStorage(), setItem: () => { throw new DOMException("Full", "QuotaExceededError"); } };
  expect(saveShowScreenLinks(() => full, "key", true)).toBe(false);
  const failingRead = { ...memoryStorage(), getItem: (): string | null => { throw new Error("broken"); } };
  expect(readShowScreenLinks(() => failingRead, "key")).toBe(false);
});
