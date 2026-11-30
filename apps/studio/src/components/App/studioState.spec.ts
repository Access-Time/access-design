import { expect, test } from "vitest";
import { initialStudioState, studioReducer } from "./studioState";
const screen = { path: "screens/booking/mobile/a.html", page: "booking/mobile" };
const snapshot = { pages: [{ path: "booking" }, { path: "booking/mobile" }], screens: [screen] };
const loaded = studioReducer(initialStudioState, { type: "snapshotLoaded", snapshot });

test("clears initial errors and preserves unchanged snapshot identity", () => {
  const failed = studioReducer(initialStudioState, { type: "snapshotFailed", message: "denied" });
  expect(failed.loadError).toBe("denied");
  expect(studioReducer(failed, { type: "snapshotLoaded", snapshot }).loadError).toBeUndefined();
  expect(studioReducer(loaded, { type: "snapshotLoaded", snapshot: structuredClone(snapshot) })).toBe(loaded);
  expect(studioReducer(loaded, { type: "snapshotFailed", message: "denied" })).toBe(loaded);
});

test("page choices request fit, screen choices request focus, and clear preserves view", () => {
  const page = studioReducer(loaded, { type: "selectPage", page: "booking" });
  expect(page.viewRequest).toEqual({ id: 1, kind: "fit" });
  const focused = studioReducer(page, { type: "focusScreen", screen });
  expect(focused.selectedPage).toBe("booking");
  expect(focused.viewRequest).toEqual({ id: 2, kind: "focus", path: screen.path });
  const cleared = studioReducer(focused, { type: "clearFocus" });
  expect(cleared.focusedScreen).toBeNull();
  expect(cleared.viewRequest).toBe(focused.viewRequest);
  expect(studioReducer(cleared, { type: "clearFocus" })).toBe(cleared);
  expect(studioReducer({ ...page, selectedPage: "booking-flow" }, { type: "focusScreen", screen }).selectedPage).toBe(screen.page);
  expect(studioReducer({ ...page, selectedPage: null }, { type: "focusScreen", screen }).selectedPage).toBe(screen.page);
});

test("selects the first page in navigation order on the first load", () => {
  expect(initialStudioState.selectedPage).toBeNull();
  expect(loaded.selectedPage).toBe("booking");
  expect(loaded.viewRequest).toEqual(initialStudioState.viewRequest);
  const rootOnly = { pages: [], screens: [{ path: "screens/a.html", page: "" }] };
  expect(studioReducer(initialStudioState, { type: "snapshotLoaded", snapshot: rootOnly }).selectedPage).toBe("");
  const rootAndPage = { pages: [{ path: "library" }], screens: [{ path: "screens/a.html", page: "" }] };
  expect(studioReducer(initialStudioState, { type: "snapshotLoaded", snapshot: rootAndPage }).selectedPage).toBe("library");
  expect(studioReducer(initialStudioState, { type: "snapshotLoaded", snapshot: { pages: [], screens: [] } }).selectedPage).toBeNull();
});

test("a removed page selects the first remaining page and requests fit; removed screens clear focus", () => {
  const focused = studioReducer({ ...loaded, selectedPage: "booking/mobile" }, { type: "focusScreen", screen });
  const remaining = { pages: [{ path: "booking" }, { path: "library" }], screens: [{ path: "screens/library/b.html", page: "library" }] };
  const fallback = studioReducer(focused, { type: "snapshotLoaded", snapshot: remaining });
  expect(fallback.selectedPage).toBe("booking");
  expect(fallback.focusedScreen).toBeNull();
  expect(fallback.viewRequest).toEqual({ kind: "fit", id: 2 });
  const emptied = studioReducer(fallback, { type: "snapshotLoaded", snapshot: { pages: [], screens: [] } });
  expect(emptied.selectedPage).toBeNull();
  expect(emptied.viewRequest).toEqual({ kind: "fit", id: 3 });
  const root = { ...loaded, selectedPage: "", focusedScreen: null };
  expect(studioReducer(root, { type: "snapshotLoaded", snapshot: { pages: [], screens: [{ path: "screens/a.html", page: "" }] } }).selectedPage).toBe("");
  expect(studioReducer(root, { type: "snapshotLoaded", snapshot: { pages: [], screens: [] } }).selectedPage).toBeNull();
});

test("the first page that appears in an empty design folder is selected and fitted", () => {
  const empty = studioReducer(initialStudioState, { type: "snapshotLoaded", snapshot: { pages: [], screens: [] } });
  const added = studioReducer(empty, { type: "snapshotLoaded", snapshot });
  expect(added.selectedPage).toBe("booking");
  expect(added.viewRequest).toEqual({ kind: "fit", id: 1 });
});
