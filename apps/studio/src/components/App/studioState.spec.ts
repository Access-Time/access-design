import { expect, test } from "vitest";
import { initialStudioState, studioReducer } from "./studioState";
const screen = { path: "screens/booking/mobile/a.html", page: "booking/mobile", metadata: { name: "A", size: { width: 390 }, diagnostics: [] } };
const data = { pages: [{ path: "booking" }, { path: "booking/mobile" }], screens: [screen] };
const loaded = studioReducer(initialStudioState, { type: "dataLoaded", data });

test("clears an initial error, preserves unchanged data identity, and takes changed metadata", () => {
  expect(studioReducer({ ...initialStudioState, loadError: "denied" }, { type: "dataLoaded", data }).loadError).toBeUndefined();
  expect(studioReducer(loaded, { type: "dataLoaded", data: structuredClone(data) })).toBe(loaded);
  for (const metadata of [{ ...screen.metadata, name: "B" }, { ...screen.metadata, size: { width: 391 } }]) {
    const changed = { ...data, screens: [{ ...screen, metadata }] };
    expect(studioReducer(loaded, { type: "dataLoaded", data: changed }).data).toBe(changed);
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
  const removed = studioReducer(focused, { type: "dataLoaded", data: { pages: [], screens: [] } });
  expect(removed.selectedPage).toBeNull();
  expect(removed.focusedScreen).toBeNull();
  expect(removed.viewRequest).toEqual({ kind: "fit", id: 2 });
  const root = { ...loaded, selectedPage: "", focusedScreen: null };
  expect(studioReducer(root, { type: "dataLoaded", data: { pages: [], screens: [{ ...screen, path: "screens/a.html", page: "" }] } }).selectedPage).toBe("");
  expect(studioReducer(root, { type: "dataLoaded", data: { pages: [], screens: [] } }).selectedPage).toBeNull();
});

test("shows a read error until data can be read, and keeps shown data when a later read fails", () => {
  const failed = studioReducer(initialStudioState, { type: "dataLoaded", data: { pages: [], screens: [] }, readError: "denied" });
  expect(failed).toEqual({ ...initialStudioState, loadError: "denied" });
  const failedAgain = studioReducer(failed, { type: "dataLoaded", data: { pages: [], screens: [] }, readError: "still denied" });
  expect(failedAgain.loadError).toBe("still denied");
  const recovered = studioReducer(failedAgain, { type: "dataLoaded", data });
  expect(recovered.data).toBe(data);
  expect(recovered.loadError).toBeUndefined();
  // A restarted process whose first read fails sends empty data with its error.
  expect(studioReducer(loaded, { type: "dataLoaded", data: { pages: [], screens: [] }, readError: "denied" })).toBe(loaded);
});
