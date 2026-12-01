import { expect, test } from "vitest";
import { locationUpdate, readStudioLocation, studioLocationHash } from "./studioLocation";
import type { StudioState } from "./studioState";

const data = { pages: [{ path: "booking" }], screens: [] };
const at = (hash: string) => ({ pathname: "/team/design/", search: "?v=2", hash });

test("reads a page and a screen from the hash", () => {
  expect(readStudioLocation("#page=booking/mobile&screen=screens/booking/mobile/a.html")).toEqual({
    page: "booking/mobile",
    screen: "screens/booking/mobile/a.html",
  });
  expect(readStudioLocation("#page=")).toEqual({ page: "", screen: null });
  expect(readStudioLocation("")).toEqual({ page: null, screen: null });
  expect(readStudioLocation("#")).toEqual({ page: null, screen: null });
});

test("decodes spaces, Unicode, and reserved characters, and keeps plus signs", () => {
  expect(readStudioLocation("#page=caf%C3%A9%20menu%2Fa%26b%3Dc")).toEqual({ page: "café menu/a&b=c", screen: null });
  expect(readStudioLocation("#page=a+b")).toEqual({ page: "a+b", screen: null });
});

test("ignores malformed values, unknown keys, and repeated keys after the first", () => {
  expect(readStudioLocation("#page=%E0%A4%A&screen=screens/a.html")).toEqual({ page: null, screen: "screens/a.html" });
  expect(readStudioLocation("#zoom=2&page")).toEqual({ page: null, screen: null });
  expect(readStudioLocation("#page=a&page=b")).toEqual({ page: "a", screen: null });
});

test("writes the selected page and focused screen, keeping slashes readable", () => {
  expect(studioLocationHash({ selectedPage: "booking/mobile", focusedScreen: null })).toBe("#page=booking/mobile");
  expect(studioLocationHash({ selectedPage: "booking", focusedScreen: "screens/booking/mobile/a b.html" })).toBe(
    "#page=booking&screen=screens/booking/mobile/a%20b.html",
  );
  expect(studioLocationHash({ selectedPage: "", focusedScreen: null })).toBe("#page=");
  expect(studioLocationHash({ selectedPage: null, focusedScreen: null })).toBe("");
});

test("written hashes read back to the same location", () => {
  const location = { selectedPage: "café/a&b=c+d%", focusedScreen: "screens/café/a&b=c+d%/ü.html" };
  expect(readStudioLocation(studioLocationHash(location))).toEqual({ page: location.selectedPage, screen: location.focusedScreen });
});

test("updates the URL with the history entry of the state, keeping its path and query, and leaves a matching URL alone", () => {
  const booking = { data, selectedPage: "booking", focusedScreen: null, historyEntry: "push" } as const;
  expect(locationUpdate(at("#page=booking"), booking)).toBeUndefined();
  expect(locationUpdate(at("#page=library"), booking)).toEqual({ method: "push", url: "/team/design/?v=2#page=booking" });
  expect(locationUpdate(at(""), { ...booking, historyEntry: "replace" })).toEqual({ method: "replace", url: "/team/design/?v=2#page=booking" });
});

test("removes the hash when no page is shown, and leaves the URL while there is no data", () => {
  const empty: Pick<StudioState, "data" | "selectedPage" | "focusedScreen" | "historyEntry"> = {
    data: { pages: [], screens: [] },
    selectedPage: null,
    focusedScreen: null,
    historyEntry: "replace",
  };
  expect(locationUpdate(at("#page=booking"), empty)).toEqual({ method: "replace", url: "/team/design/?v=2" });
  expect(locationUpdate(at(""), empty)).toBeUndefined();
  expect(locationUpdate(at("#page=booking"), { ...empty, data: undefined })).toBeUndefined();
});
