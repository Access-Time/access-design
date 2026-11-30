import { expect, test } from "vitest";
import { isDesignFolderData, isLiveRevision } from "./designFolderData";

const metadata = { name: "Start", size: { width: 390 }, diagnostics: [] };

test("accepts data with pages and screens with metadata, including an empty folder", () => {
  expect(isDesignFolderData({ pages: [], screens: [] })).toBe(true);
  expect(
    isDesignFolderData({
      pages: [{ path: "booking" }, { path: "booking/mobile" }],
      screens: [
        { path: "screens/booking/mobile/start.html", page: "booking/mobile", metadata },
        { path: "screens/overview.html", page: "", metadata: { name: "Overview", size: {}, diagnostics: [] } },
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
  ["a screen without a page", { pages: [], screens: [{ path: "screens/a.html", metadata }] }],
  ["a screen with a path that is not text", { pages: [], screens: [{ path: 1, page: "", metadata }] }],
  ["a screen without metadata", { pages: [], screens: [{ path: "screens/a.html", page: "" }] }],
  ["a screen with an invalid size", { pages: [], screens: [{ path: "screens/a.html", page: "", metadata: { ...metadata, size: { width: 0 } } }] }],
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
