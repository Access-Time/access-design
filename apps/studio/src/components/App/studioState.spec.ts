import { describe, expect, test } from "vitest";
import { canvasMessage } from "./appModel";
import { initialStudioState, studioReducer, type StudioState } from "./studioState";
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

test("choosing All screens clears page selection and screen focus, then requests Fit", () => {
  const focused = studioReducer(loaded, { type: "focusScreen", screen });
  expect(studioReducer(focused, { type: "selectPage", page: null })).toMatchObject({
    selectedPage: null,
    focusedScreen: null,
    viewRequest: { id: 2, kind: "fit" },
  });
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

test("opening a location with a known screen selects the named page and focuses the screen", () => {
  const opened = studioReducer(loaded, { type: "openLocation", location: { page: "booking", screen: screen.path } });
  expect(opened.selectedPage).toBe("booking");
  expect(opened.focusedScreen).toBe(screen.path);
  expect(opened.viewRequest).toEqual({ id: 1, kind: "focus", path: screen.path });
  expect(studioReducer(opened, { type: "openLocation", location: { page: "booking", screen: screen.path } })).toEqual(opened);
  // A missing page, an unknown page, or a page that does not hold the screen shows the screen with its own page.
  for (const page of [null, "drafts", "booking-flow"]) {
    expect(studioReducer(loaded, { type: "openLocation", location: { page, screen: screen.path } }).selectedPage).toBe(screen.page);
  }
});

test("opening a location with a known page selects it, clears focus, and requests fit", () => {
  const focused = studioReducer(loaded, { type: "focusScreen", screen });
  const opened = studioReducer(focused, { type: "openLocation", location: { page: "booking/mobile", screen: "screens/gone.html" } });
  expect(opened).toMatchObject({ selectedPage: "booking/mobile", focusedScreen: null, viewRequest: { id: 2, kind: "fit" } });
  expect(studioReducer(opened, { type: "openLocation", location: { page: "booking/mobile", screen: null } })).toEqual(opened);
  const rootScreen = { path: "screens/a.html", page: "", name: "A" };
  const withRoot = studioReducer(initialStudioState, { type: "dataLoaded", data: { ...data, screens: [screen, rootScreen] } });
  expect(studioReducer(withRoot, { type: "openLocation", location: { page: "", screen: null } }).selectedPage).toBe("");
});

test("opening an unknown location falls back to the first page, and does nothing without data", () => {
  const mobile = studioReducer(loaded, { type: "selectPage", page: "booking/mobile" });
  for (const location of [{ page: null, screen: null }, { page: "drafts", screen: "screens/gone.html" }, { page: "", screen: null }]) {
    expect(studioReducer(mobile, { type: "openLocation", location })).toMatchObject({ selectedPage: "booking", focusedScreen: null, viewRequest: { id: 2, kind: "fit" } });
  }
  expect(studioReducer(loaded, { type: "openLocation", location: { page: "drafts", screen: null } })).toEqual(loaded);
});

test("a location opened before there is data shows with the first data, and an unchanged location still makes a new state", () => {
  const location = { page: "booking", screen: screen.path };
  const failed = studioReducer(initialStudioState, { type: "dataLoaded", data: { pages: [], screens: [] }, readError: "denied" });
  const waiting = studioReducer(failed, { type: "openLocation", location });
  expect(waiting).toMatchObject({ selectedPage: null, focusedScreen: null, pendingLocation: location });
  const recovered = studioReducer(waiting, { type: "dataLoaded", data });
  expect(recovered).toMatchObject({ selectedPage: "booking", focusedScreen: screen.path, viewRequest: { kind: "focus", path: screen.path } });
  expect(recovered.pendingLocation).toBeUndefined();
  expect(recovered.loadError).toBeUndefined();
  // A new state lets the URL be rewritten when it names something that is not shown.
  const unknown = studioReducer(loaded, { type: "openLocation", location: { page: "drafts", screen: null } });
  expect(unknown).not.toBe(loaded);
});

test("page and screen choices and a cleared focus add a history entry; other transitions replace it", () => {
  const page = studioReducer(loaded, { type: "selectPage", page: "booking/mobile" });
  expect(page.historyEntry).toBe("push");
  const focused = studioReducer(page, { type: "focusScreen", screen });
  expect(focused.historyEntry).toBe("push");
  expect(studioReducer(focused, { type: "clearFocus" }).historyEntry).toBe("push");
  const failed = studioReducer(focused, { type: "dataLoaded", data: { pages: [], screens: [] }, readError: "denied" });
  expect(failed).toBe(focused);
  expect(studioReducer(initialStudioState, { type: "dataLoaded", data, readError: "denied" }).historyEntry).toBe("replace");
  expect(studioReducer(focused, { type: "openLocation", location: { page: "booking", screen: null } }).historyEntry).toBe("replace");
  expect(studioReducer(focused, { type: "dataLoaded", data: { pages: [{ path: "booking" }], screens: [] } }).historyEntry).toBe("replace");
  expect(loaded.historyEntry).toBe("replace");
});

describe("following a screen link", () => {
  const start = { path: "screens/booking/start.html", page: "booking", name: "Start" };
  const choose = { path: "screens/booking/choose.html", page: "booking", name: "Choose" };
  const library = { path: "screens/library/list.html", page: "library", name: "List" };
  const linked = { pages: [{ path: "booking" }, { path: "library" }], screens: [start, choose, library] };
  const onStart = studioReducer(studioReducer(initialStudioState, { type: "dataLoaded", data: linked }), { type: "focusScreen", screen: start });
  const message = "The linked screen is not available.";
  const follow = (state: StudioState, value: string, source = start.path) =>
    studioReducer(state, { type: "followScreenLink", link: { source, value } });

  test("an available link on the same page focuses its target like a screen choice", () => {
    const followed = follow(onStart, "choose.html#step");
    expect(followed).toMatchObject({
      selectedPage: "booking",
      focusedScreen: choose.path,
      viewRequest: { id: onStart.viewRequest.id + 1, kind: "focus", path: choose.path },
      historyEntry: "push",
    });
    expect(followed).toEqual(studioReducer(onStart, { type: "focusScreen", screen: choose }));
  });

  test("a target on another page switches the selected page", () => {
    expect(follow(onStart, "../library/list.html")).toMatchObject({ selectedPage: "library", focusedScreen: library.path, historyEntry: "push" });
  });

  test("a link to its own screen focuses that screen again", () => {
    const followed = follow(onStart, "start.html");
    expect(followed.focusedScreen).toBe(start.path);
    expect(followed.viewRequest).toEqual({ id: onStart.viewRequest.id + 1, kind: "focus", path: start.path });
  });

  test("an unavailable target keeps the view, the focus, and the history, and sets the message", () => {
    for (const value of ["missing.html", "", "https://example.com/", "../../theme.css"]) {
      expect(follow(onStart, value)).toEqual({ ...onStart, historyEntry: "replace", screenLinkMessage: message });
    }
    expect(canvasMessage(follow(onStart, "missing.html"), [start])).toEqual({ title: message });
  });

  test("the next navigation clears the message, and a data change keeps it", () => {
    const failed = follow(onStart, "missing.html");
    expect(follow(failed, "choose.html").screenLinkMessage).toBeUndefined();
    expect(follow(failed, "missing.html").screenLinkMessage).toBe(message);
    expect(studioReducer(failed, { type: "focusScreen", screen: choose }).screenLinkMessage).toBeUndefined();
    expect(studioReducer(failed, { type: "selectPage", page: "library" }).screenLinkMessage).toBeUndefined();
    expect(studioReducer(failed, { type: "openLocation", location: { page: "booking", screen: start.path } }).screenLinkMessage).toBeUndefined();
    const unfocused = studioReducer(failed, { type: "clearFocus" });
    expect(unfocused.screenLinkMessage).toBeUndefined();
    const failedUnfocused = follow(unfocused, "missing.html");
    expect(studioReducer(failedUnfocused, { type: "clearFocus" })).toBe(failedUnfocused);
    expect(studioReducer(unfocused, { type: "clearFocus" })).toBe(unfocused);
    expect(studioReducer(failed, { type: "dataLoaded", data: { ...linked, screens: [start, choose] } }).screenLinkMessage).toBe(message);
    const pageRemoved = { pages: [{ path: "library" }], screens: [library] };
    expect(studioReducer(failed, { type: "dataLoaded", data: pageRemoved }).screenLinkMessage).toBeUndefined();
  });

  test("a link followed before there is data changes nothing", () => {
    expect(follow(initialStudioState, "choose.html")).toBe(initialStudioState);
  });
});
