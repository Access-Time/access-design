import { expect, test } from "vitest";
import { canvasMessage, shownScreens, startStudio } from "./appModel";
import { initialStudioState } from "./studioState";
import { entryData, entryPage } from "../../test/entryDocument";

const metadata = { name: "Screen", size: {}, diagnostics: [] };
const snapshot = { pages: [{ path: "booking" }], screens: [
  { path: "screens/booking/a.html", page: "booking", metadata },
  { path: "screens/booking/mobile/b.html", page: "booking/mobile", metadata },
  { path: "screens/booking-flow/c.html", page: "booking-flow", metadata },
] };

test("filters descendants without matching sibling prefixes", () => {
  expect(shownScreens(initialStudioState)).toEqual([]);
  expect(shownScreens({ ...initialStudioState, snapshot })).toEqual(snapshot.screens);
  expect(shownScreens({ ...initialStudioState, snapshot, selectedPage: "booking" })).toEqual(snapshot.screens.slice(0, 2));
});

test("distinguishes loading, initial failure, empty design folder, and empty page", () => {
  expect(canvasMessage(initialStudioState, [])).toBeUndefined();
  expect(canvasMessage({ ...initialStudioState, loadError: "denied" }, [])).toEqual({ title: "denied", alert: true });
  expect(canvasMessage({ ...initialStudioState, snapshot: { pages: [], screens: [] } }, [])?.title).toBe("No HTML screens found.");
  expect(canvasMessage({ ...initialStudioState, snapshot }, [])?.title).toBe("No screens on this page.");
  expect(canvasMessage({ ...initialStudioState, snapshot }, snapshot.screens)).toBeUndefined();
});

test("starts from the data of the entry document", () => {
  const live = { ...entryData, live: { instanceId: "a", revision: 2 } };
  const start = startStudio(entryPage(JSON.stringify(live)));
  expect(start.data).toEqual(live);
  expect(start.state).toEqual({ ...initialStudioState, snapshot: entryData });
});

test("shows an error over an empty folder when the entry document has no valid data", () => {
  const start = startStudio(entryPage(null));
  expect(start.data).toEqual({ pages: [], screens: [] });
  expect(canvasMessage(start.state, [])).toEqual({ title: expect.stringContaining("Run access-design build again"), alert: true });
});
