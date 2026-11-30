import { expect, test } from "vitest";
import { initialStudioState, studioReducer } from "./studioState";
const screen = { path: "screens/booking/mobile/a.html", page: "booking/mobile", metadata: { name: "A", size: { width: 390 }, diagnostics: [] } };
const snapshot = { pages: [{ path: "booking" }, { path: "booking/mobile" }], screens: [screen] };
const loaded = studioReducer(initialStudioState, { type: "snapshotLoaded", snapshot });

test("clears an initial error, preserves unchanged snapshot identity, and takes changed metadata", () => {
  expect(studioReducer({ ...initialStudioState, loadError: "denied" }, { type: "snapshotLoaded", snapshot }).loadError).toBeUndefined();
  expect(studioReducer(loaded, { type: "snapshotLoaded", snapshot: structuredClone(snapshot) })).toBe(loaded);
  for (const metadata of [{ ...screen.metadata, name: "B" }, { ...screen.metadata, size: { width: 391 } }]) {
    const changed = { ...snapshot, screens: [{ ...screen, metadata }] };
    expect(studioReducer(loaded, { type: "snapshotLoaded", snapshot: changed }).snapshot).toBe(changed);
  }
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
});

test("removed pages request fit and removed screens clear focus", () => {
  const focused = studioReducer({ ...loaded, selectedPage: "booking" }, { type: "focusScreen", screen });
  const removed = studioReducer(focused, { type: "snapshotLoaded", snapshot: { pages: [], screens: [] } });
  expect(removed.selectedPage).toBeNull();
  expect(removed.focusedScreen).toBeNull();
  expect(removed.viewRequest).toEqual({ kind: "fit", id: 2 });
  const root = { ...loaded, selectedPage: "", focusedScreen: null };
  expect(studioReducer(root, { type: "snapshotLoaded", snapshot: { pages: [], screens: [{ ...screen, path: "screens/a.html", page: "" }] } }).selectedPage).toBe("");
  expect(studioReducer(root, { type: "snapshotLoaded", snapshot: { pages: [], screens: [] } }).selectedPage).toBeNull();
});
