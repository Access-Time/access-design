import { expect, test } from "vitest";
import { canvasMessage, shownScreens, startStudio } from "./appModel";
import { initialStudioState } from "./studioState";
import { entryData, entryPage } from "../../test/entryDocument";

const data = { pages: [{ path: "booking" }], screens: [
  { path: "screens/booking/a.html", page: "booking", name: "Screen" },
  { path: "screens/booking/mobile/b.html", page: "booking/mobile", name: "Screen" },
  { path: "screens/booking-flow/c.html", page: "booking-flow", name: "Screen" },
] };

test("shows the selected page with its descendants, without matching sibling prefixes", () => {
  expect(shownScreens(initialStudioState)).toEqual([]);
  expect(shownScreens({ ...initialStudioState, data })).toEqual([]);
  expect(shownScreens({ ...initialStudioState, data, selectedPage: "booking" })).toEqual(data.screens.slice(0, 2));
});

test("the screen link message shows while screens are on the canvas, and before the empty page and empty folder messages", () => {
  const title = "The linked screen is not available.";
  const withMessage = { ...initialStudioState, data, screenLinkMessage: title };
  expect(canvasMessage(withMessage, data.screens)).toEqual({ title });
  expect(canvasMessage(withMessage, [])).toEqual({ title });
  expect(canvasMessage({ ...withMessage, data: { pages: [], screens: [] } }, [])).toEqual({ title });
});

test("an export can show all selected screens or filter them by page", () => {
  expect(shownScreens({ ...initialStudioState, data }, true)).toEqual(data.screens);
  expect(shownScreens({ ...initialStudioState, data, selectedPage: "booking" }, true)).toEqual(data.screens.slice(0, 2));
});

test("distinguishes loading, initial failure, empty design folder, and empty page", () => {
  expect(canvasMessage(initialStudioState, [])).toBeUndefined();
  expect(canvasMessage({ ...initialStudioState, loadError: "denied" }, [])).toEqual({ title: "denied", alert: true });
  expect(canvasMessage({ ...initialStudioState, data: { pages: [], screens: [] } }, [])?.title).toBe("No HTML screens found.");
  expect(canvasMessage({ ...initialStudioState, data }, [])?.title).toBe("No screens on this page.");
  expect(canvasMessage({ ...initialStudioState, data }, data.screens)).toBeUndefined();
});

test("starts from the data of the entry document", () => {
  const live = { ...entryData, live: { instanceId: "a", revision: 2 } };
  const start = startStudio(entryPage(JSON.stringify(live)));
  expect(start.data).toEqual(live);
  expect(start.state).toEqual({ ...initialStudioState, data: entryData, selectedPage: "booking" });
});

test("starts on the page and screen that the URL hash names", () => {
  const path = "screens/booking/a #.html";
  const start = startStudio(entryPage(JSON.stringify(entryData), "/", "#page=booking&screen=screens/booking/a%20%23.html"));
  expect(start.state).toMatchObject({ selectedPage: "booking", focusedScreen: path, viewRequest: { kind: "focus", path } });
  expect(startStudio(entryPage(JSON.stringify(entryData), "/", "#page=missing")).state.selectedPage).toBe("booking");
});

test("starts an export in Fit with only the pages of exported screens", () => {
  const screens = [...data.screens, { path: "screens/booking/another.html", page: "booking", name: "Another" },
    { path: "screens/home.html", page: "", name: "Home" }];
  const exported = { ...entryData, screens, embeddedFiles: { text: {}, assets: {} } };
  const start = startStudio(entryPage(JSON.stringify(exported), "/", "#screen=screens/booking/a%20%23.html"));
  const expected = { ...exported, pages: [{ path: "booking" }, { path: "booking/mobile" }, { path: "booking-flow" }] };
  expect(start.data).toEqual(expected);
  expect(start.state).toEqual({ ...initialStudioState, data: expected });
  expect(start.screenListsKey).toBeUndefined();
});

test("keeps every ancestor of an exported screen even when only the nested screen is selected", () => {
  const screens = [
    { path: "screens/library/components.html", page: "library", name: "Components" },
    { path: "screens/sign-in/reset-password/mobile/step.html", page: "sign-in/reset-password/mobile", name: "Step" },
  ];
  const exported = { ...entryData, screens, embeddedFiles: { text: {}, assets: {} } };
  const start = startStudio(entryPage(JSON.stringify(exported)));
  expect(start.data.pages.map(({ path }) => path)).toEqual([
    "library", "sign-in", "sign-in/reset-password", "sign-in/reset-password/mobile",
  ]);
  expect(shownScreens({ data: start.data, selectedPage: "sign-in" }, true)).toEqual([screens[1]]);
});

test("stores screen list choices per design folder: by folder ID when served live, by document URL when built", () => {
  const live = JSON.stringify({ ...entryData, designFolderId: "a1", live: { instanceId: "a", revision: 0 } });
  const other = JSON.stringify({ ...entryData, designFolderId: "b2", live: { instanceId: "b", revision: 0 } });
  expect(startStudio(entryPage(live, "/")).screenListsKey).not.toBe(startStudio(entryPage(other, "/")).screenListsKey);
  expect(startStudio(entryPage(live, "/")).screenListsKey).toBe(startStudio(entryPage(live, "/index.html")).screenListsKey);
  const built = startStudio(entryPage(undefined, "/one/.design/index.html")).screenListsKey;
  expect(startStudio(entryPage(undefined, "/one/.design/")).screenListsKey).toBe(built);
  expect(startStudio(entryPage(undefined, "/two/.design/index.html")).screenListsKey).not.toBe(built);
  expect(startStudio(entryPage(null, "/one/.design/")).screenListsKey).toBe(built);
});

test("shows an error over an empty folder when the entry document has no valid data", () => {
  const start = startStudio(entryPage(null));
  expect(start.data).toEqual({ pages: [], screens: [] });
  expect(canvasMessage(start.state, [])).toEqual({ title: expect.stringContaining("Run access-design build again"), alert: true });
});

test("shows why the local process could not read the design folder", () => {
  const failed = { pages: [], screens: [], live: { instanceId: "a", revision: 0, readError: "Could not read the design folder: EACCES" } };
  const start = startStudio(entryPage(JSON.stringify(failed), "/", "#page=booking"));
  expect(start.data).toEqual(failed);
  expect(start.state.data).toBeUndefined();
  expect(start.state.pendingLocation).toEqual({ page: "booking", screen: null });
  expect(canvasMessage(start.state, [])).toEqual({ title: "Could not read the design folder: EACCES", alert: true });
});
