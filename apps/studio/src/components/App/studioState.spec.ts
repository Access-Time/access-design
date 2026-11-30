import { expect, test } from "vitest";
import { initialStudioState, studioReducer } from "./studioState";
const screen = { path: "screens/booking/mobile/a.html", page: "booking/mobile", name: "A" };
const data = { pages: [{ path: "booking" }, { path: "booking/mobile" }], screens: [screen] };
const loaded = studioReducer(initialStudioState, { type: "dataLoaded", data });

test("clears an initial error, preserves unchanged data identity, and takes a changed name", () => {
  expect(studioReducer({ ...initialStudioState, loadError: "denied" }, { type: "dataLoaded", data }).loadError).toBeUndefined();
  expect(studioReducer(loaded, { type: "dataLoaded", data: structuredClone(data) })).toBe(loaded);
  const changed = { ...data, screens: [{ ...screen, name: "B" }] };
  expect(studioReducer(loaded, { type: "dataLoaded", data: changed }).data).toBe(changed);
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
  const rootScreen = { path: "screens/a.html", page: "", name: "A" };
  const rootOnly = { pages: [], screens: [rootScreen] };
  expect(studioReducer(initialStudioState, { type: "dataLoaded", data: rootOnly }).selectedPage).toBe("");
  const rootAndPage = { pages: [{ path: "library" }], screens: [rootScreen] };
  expect(studioReducer(initialStudioState, { type: "dataLoaded", data: rootAndPage }).selectedPage).toBe("library");
  expect(studioReducer(initialStudioState, { type: "dataLoaded", data: { pages: [], screens: [] } }).selectedPage).toBeNull();
});

test("a removed page selects the first remaining page and requests fit; removed screens clear focus", () => {
  const focused = studioReducer({ ...loaded, selectedPage: "booking/mobile" }, { type: "focusScreen", screen });
  const remaining = { pages: [{ path: "booking" }, { path: "library" }], screens: [{ path: "screens/library/b.html", page: "library", name: "B" }] };
  const fallback = studioReducer(focused, { type: "dataLoaded", data: remaining });
  expect(fallback.selectedPage).toBe("booking");
  expect(fallback.focusedScreen).toBeNull();
  expect(fallback.viewRequest).toEqual({ kind: "fit", id: 2 });
  const emptied = studioReducer(fallback, { type: "dataLoaded", data: { pages: [], screens: [] } });
  expect(emptied.selectedPage).toBeNull();
  expect(emptied.viewRequest).toEqual({ kind: "fit", id: 3 });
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

test("the first page that appears in an empty design folder is selected and fitted", () => {
  const empty = studioReducer(initialStudioState, { type: "dataLoaded", data: { pages: [], screens: [] } });
  const added = studioReducer(empty, { type: "dataLoaded", data });
  expect(added.selectedPage).toBe("booking");
  expect(added.viewRequest).toEqual({ kind: "fit", id: 1 });
});
