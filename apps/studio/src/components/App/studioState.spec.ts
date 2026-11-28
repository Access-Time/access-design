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
});

test("removed pages request fit and removed screens clear focus", () => {
  const focused = studioReducer({ ...loaded, selectedPage: "booking" }, { type: "focusScreen", screen });
  const removed = studioReducer(focused, { type: "snapshotLoaded", snapshot: { pages: [], screens: [] } });
  expect(removed.selectedPage).toBeNull();
  expect(removed.focusedScreen).toBeNull();
  expect(removed.viewRequest).toEqual({ kind: "fit", id: 2 });
  const root = { ...loaded, selectedPage: "", focusedScreen: null };
  expect(studioReducer(root, { type: "snapshotLoaded", snapshot: { pages: [], screens: [{ path: "screens/a.html", page: "" }] } }).selectedPage).toBe("");
  expect(studioReducer(root, { type: "snapshotLoaded", snapshot: { pages: [], screens: [] } }).selectedPage).toBeNull();
});
