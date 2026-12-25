import { expect, test } from "vitest";
import { canvasMessage, shownScreens, startStudio, panelSpace } from "./appModel";
import { designSourceOf, readDesignSource } from "./designSource";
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

const folderData = { pages: entryData.pages, screens: entryData.screens };
const liveData = (readError?: string) => ({
  ...entryData, kind: "live" as const, designFolderId: "a1",
  live: readError === undefined ? { instanceId: "a", revision: 2 } : { instanceId: "a", revision: 0, readError },
});
const exportData = (screens = data.screens) => ({ kind: "export" as const, pages: data.pages, screens, embeddedFiles: { text: {}, assets: {} } });

test("starts from the data of a live or built design source on its first page", () => {
  const expected = { ...initialStudioState, data: folderData, selectedPage: "booking" };
  expect(startStudio(designSourceOf(liveData(), "/"), "")).toEqual(expected);
  expect(startStudio(designSourceOf(entryData, "/"), "")).toEqual(expected);
});

test("starts on the page and screen that the URL hash names", () => {
  const path = "screens/booking/a #.html";
  const source = designSourceOf(entryData, "/");
  expect(startStudio(source, "#page=booking&screen=screens/booking/a%20%23.html"))
    .toMatchObject({ selectedPage: "booking", focusedScreen: path, viewRequest: { kind: "focus", path } });
  expect(startStudio(source, "#page=missing").selectedPage).toBe("booking");
});

test("starts a source that shows all screens in Fit with every screen, whatever the URL hash names", () => {
  const source = designSourceOf(exportData(), "/");
  const state = startStudio(source, "#screen=screens/booking/a.html");
  expect(state).toEqual({ ...initialStudioState, data: { pages: data.pages, screens: data.screens } });
  expect(shownScreens(state, source.capabilities.showAllScreens)).toEqual(data.screens);
});

test("shows an error over an empty folder when the entry document has no valid data", () => {
  const state = startStudio(readDesignSource(entryPage(null)), "#page=booking");
  expect(state).toEqual({ ...initialStudioState, loadError: expect.stringContaining("Run access-design build again") });
  expect(canvasMessage(state, [])).toEqual({ title: expect.stringContaining("Run access-design build again"), alert: true });
});

test("shows why the local process could not read the design folder, and keeps the URL location for the first data", () => {
  const failed = { ...liveData("Could not read the design folder: EACCES"), pages: [], screens: [] };
  const state = startStudio(designSourceOf(failed, "/"), "#page=booking");
  expect(state.data).toBeUndefined();
  expect(state.pendingLocation).toEqual({ page: "booking", screen: null });
  expect(canvasMessage(state, [])).toEqual({ title: "Could not read the design folder: EACCES", alert: true });
});

test("the panel space follows the open panel and the export layout", () => {
  expect(panelSpace(false, false)).toBe("none");
  expect(panelSpace(false, true)).toBe("none");
  expect(panelSpace(true, false)).toBe("studio");
  expect(panelSpace(true, true)).toBe("embedded");
});
