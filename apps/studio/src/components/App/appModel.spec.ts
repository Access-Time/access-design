import { expect, test } from "vitest";
import { canvasMessage, shownScreens, startStudio } from "./appModel";
import { initialStudioState } from "./studioState";
import { entryData, entryPage } from "../../test/entryDocument";

const metadata = { name: "Screen", size: {}, diagnostics: [] };
const data = { pages: [{ path: "booking" }], screens: [
  { path: "screens/booking/a.html", page: "booking", metadata },
  { path: "screens/booking/mobile/b.html", page: "booking/mobile", metadata },
  { path: "screens/booking-flow/c.html", page: "booking-flow", metadata },
] };

test("filters descendants without matching sibling prefixes", () => {
  expect(shownScreens(initialStudioState)).toEqual([]);
  expect(shownScreens({ ...initialStudioState, data })).toEqual(data.screens);
  expect(shownScreens({ ...initialStudioState, data, selectedPage: "booking" })).toEqual(data.screens.slice(0, 2));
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
  expect(start.state).toEqual({ ...initialStudioState, data: entryData });
});

test("shows an error over an empty folder when the entry document has no valid data", () => {
  const start = startStudio(entryPage(null));
  expect(start.data).toEqual({ pages: [], screens: [] });
  expect(canvasMessage(start.state, [])).toEqual({ title: expect.stringContaining("Run access-design build again"), alert: true });
});

test("shows why the local process could not read the design folder", () => {
  const failed = { pages: [], screens: [], live: { instanceId: "a", revision: 0, readError: "Could not read the design folder: EACCES" } };
  const start = startStudio(entryPage(JSON.stringify(failed)));
  expect(start.data).toEqual(failed);
  expect(start.state.data).toBeUndefined();
  expect(canvasMessage(start.state, [])).toEqual({ title: "Could not read the design folder: EACCES", alert: true });
});
