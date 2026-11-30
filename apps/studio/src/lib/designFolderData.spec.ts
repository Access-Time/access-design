import { expect, test } from "vitest";
import { isDesignFolderData, isLiveRevision } from "./designFolderData";

test("accepts data with pages and named screens, including an empty folder", () => {
  expect(isDesignFolderData({ pages: [], screens: [] })).toBe(true);
  expect(
    isDesignFolderData({
      pages: [{ path: "booking" }, { path: "booking/mobile" }],
      screens: [
        { path: "screens/booking/mobile/start.html", page: "booking/mobile", name: "Start" },
        { path: "screens/overview.html", page: "", name: "" },
      ],
    }),
  ).toBe(true);
});

test.each([
  ["null", null],
  ["a list", []],
  ["a missing page list", { screens: [] }],
  ["a missing screen list", { pages: [] }],
  ["a page list that is not a list", { pages: {}, screens: [] }],
  ["a page without a path", { pages: [{}], screens: [] }],
  ["a page that is text", { pages: ["booking"], screens: [] }],
  ["a screen without a page", { pages: [], screens: [{ path: "screens/a.html", name: "A" }] }],
  ["a screen with a path that is not text", { pages: [], screens: [{ path: 1, page: "", name: "A" }] }],
  ["a screen without a name", { pages: [], screens: [{ path: "screens/a.html", page: "" }] }],
  ["a screen with a name that is not text", { pages: [], screens: [{ path: "screens/a.html", page: "", name: 1 }] }],
  // Data from before the name moved out of the metadata: build again.
  ["a screen with only nested metadata", { pages: [], screens: [{ path: "screens/a.html", page: "", metadata: { name: "A", size: {}, diagnostics: [] } }] }],
  ["a null screen", { pages: [], screens: [null] }],
])("rejects %s", (_name, value) => {
  expect(isDesignFolderData(value)).toBe(false);
});

test("checks a live revision", () => {
  expect(isLiveRevision({ instanceId: "a", revision: 0 })).toBe(true);
  expect(isLiveRevision({ instanceId: "a", revision: 0, readError: "denied" })).toBe(true);
  for (const value of [null, {}, { instanceId: "a" }, { instanceId: 1, revision: 0 }, { instanceId: "a", revision: "1" }, { instanceId: "a", revision: 0, readError: 1 }]) {
    expect(isLiveRevision(value), JSON.stringify(value)).toBe(false);
  }
});
