import { expect, test } from "vitest";
import { collapsedAfterSelect, expandPage, readCollapsedPages, saveCollapsedPages, screenListsKey, setPagesCollapsed, toggleCollapsedPage, toggleWithNestedPages } from "./screenLists";
import type { PreferenceStorage } from "../../lib/preferenceStorage";

function memoryStorage(initial: Record<string, string> = {}): PreferenceStorage & { items: Map<string, string> } {
  const items = new Map(Object.entries(initial));
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => void items.set(key, value),
    removeItem: (key) => void items.delete(key),
  };
}

const pages = ["booking", "booking/mobile", "booking-flow", ""];

test("pages start expanded, and a toggle collapses and expands only the chosen page", () => {
  const none = readCollapsedPages(() => memoryStorage(), "key");
  expect([...none]).toEqual([]);
  const collapsed = toggleCollapsedPage(none, "booking");
  expect([...collapsed]).toEqual(["booking"]);
  expect(none.has("booking")).toBe(false);
  const both = toggleCollapsedPage(collapsed, "");
  expect(both.has("booking/mobile")).toBe(false);
  expect(both.has("booking-flow")).toBe(false);
  expect([...toggleCollapsedPage(both, "booking")]).toEqual([""]);
});

test("an Alt-click sets the page and every nested page to the opposite of the page's state", () => {
  const collapsible = ["booking", "booking/mobile", "booking/mobile/ios", "booking-flow", ""];
  // An expanded page collapses with its nested pages, also those that were already collapsed.
  const collapsed = toggleWithNestedPages(new Set(["booking/mobile", "booking-flow"]), "booking", collapsible);
  expect([...collapsed].sort()).toEqual(["booking", "booking-flow", "booking/mobile", "booking/mobile/ios"]);
  // A collapsed page expands with its nested pages. Sibling pages with a similar prefix keep their choice.
  expect([...toggleWithNestedPages(collapsed, "booking", collapsible)]).toEqual(["booking-flow"]);
  expect([...toggleWithNestedPages(new Set(["booking"]), "booking/mobile", collapsible)].sort()).toEqual(["booking", "booking/mobile", "booking/mobile/ios"]);
  // The root page has no nested pages.
  expect([...toggleWithNestedPages(new Set(), "", collapsible)]).toEqual([""]);
});

test("setting pages collapsed or expanded changes only those pages", () => {
  const collapsed = new Set(["library"]);
  expect([...setPagesCollapsed(collapsed, ["booking", "library"], true)].sort()).toEqual(["booking", "library"]);
  expect([...setPagesCollapsed(new Set(["booking", "library"]), ["booking"], false)]).toEqual(["library"]);
  // No change returns the same set, which tells the caller that nothing changed.
  expect(setPagesCollapsed(collapsed, ["library"], true)).toBe(collapsed);
  expect(setPagesCollapsed(collapsed, ["booking"], false)).toBe(collapsed);
  expect(setPagesCollapsed(collapsed, [], true)).toBe(collapsed);
});

test("selecting a page expands its list and leaves other choices alone", () => {
  const collapsed = new Set(["booking", "library"]);
  expect([...expandPage(collapsed, "booking")]).toEqual(["library"]);
  // An expanded page returns the same set, which tells the caller that nothing changed.
  expect(expandPage(collapsed, "booking-flow")).toBe(collapsed);
  expect(expandPage(collapsed, "booking/mobile")).toBe(collapsed);
});

test("selecting a page expands its list, except during a search, which keeps the stored choices", () => {
  const collapsed = new Set(["booking", "library"]);
  expect([...collapsedAfterSelect(collapsed, "booking", false)]).toEqual(["library"]);
  expect(collapsedAfterSelect(collapsed, "booking", true)).toBe(collapsed);
  expect(collapsedAfterSelect(collapsed, "checkout", false)).toBe(collapsed);
});

test("saved choices load again under the same key, including the Uncategorized page", () => {
  const storage = memoryStorage();
  const key = screenListsKey(undefined, "/designs/.design/index.html");
  expect(saveCollapsedPages(() => storage, key, new Set(["booking/mobile", ""]), pages)).toBe(true);
  expect([...readCollapsedPages(() => storage, key)].sort()).toEqual(["", "booking/mobile"]);
  // Expanding every page leaves no stored entry.
  expect(saveCollapsedPages(() => storage, key, new Set(), pages)).toBe(true);
  expect(storage.items.size).toBe(0);
  expect([...readCollapsedPages(() => storage, key)]).toEqual([]);
});

test("design folders do not share keys, while one folder's document URLs do", () => {
  const entry = screenListsKey(undefined, "/team/app/.design/index.html");
  expect(screenListsKey(undefined, "/team/app/.design/")).toBe(entry);
  expect(screenListsKey(undefined, "/team/app-two/.design/index.html")).not.toBe(entry);
  expect(screenListsKey(undefined, "/team/app/.design-old/index.html")).not.toBe(entry);
  // Every local process serves its folder at the root, so the folder ID separates them.
  expect(screenListsKey("a1", "/")).toBe(screenListsKey("a1", "/index.html"));
  expect(screenListsKey("a1", "/")).not.toBe(screenListsKey("b2", "/"));
  expect(screenListsKey("a1", "/")).not.toBe(screenListsKey(undefined, "/"));

  const storage = memoryStorage();
  saveCollapsedPages(() => storage, screenListsKey("a1", "/"), new Set(["booking"]), pages);
  expect([...readCollapsedPages(() => storage, screenListsKey("b2", "/"))]).toEqual([]);
});

test("a save keeps only pages that exist, so removed pages leave no stale choices", () => {
  const storage = memoryStorage();
  saveCollapsedPages(() => storage, "key", new Set(["booking", "old-page"]), pages);
  expect([...readCollapsedPages(() => storage, "key")]).toEqual(["booking"]);
});

test("invalid stored data reads as no choices", () => {
  for (const value of ["not json", "null", "[]", '{"collapsed":"booking"}', '{"collapsed":["booking",3]}', "{}"]) {
    expect([...readCollapsedPages(() => memoryStorage({ key: value }), "key")]).toEqual([]);
  }
});

test("unavailable or failing storage reads as no choices and reports a failed save", () => {
  const unavailable = (): PreferenceStorage => {
    throw new DOMException("Access denied", "SecurityError");
  };
  expect([...readCollapsedPages(unavailable, "key")]).toEqual([]);
  expect(saveCollapsedPages(unavailable, "key", new Set(["booking"]), pages)).toBe(false);

  const full = { ...memoryStorage(), setItem: () => { throw new DOMException("Full", "QuotaExceededError"); } };
  expect(saveCollapsedPages(() => full, "key", new Set(["booking"]), pages)).toBe(false);
  const failingRead = { ...memoryStorage(), getItem: (): string | null => { throw new Error("broken"); } };
  expect([...readCollapsedPages(() => failingRead, "key")]).toEqual([]);
});
