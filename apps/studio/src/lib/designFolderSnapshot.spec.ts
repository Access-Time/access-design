import { expect, test } from "vitest";
import { isDesignFolderSnapshot } from "./designFolderSnapshot";

test("accepts a snapshot with pages and screens, including an empty one", () => {
  expect(isDesignFolderSnapshot({ pages: [], screens: [] })).toBe(true);
  expect(
    isDesignFolderSnapshot({
      pages: [{ path: "booking" }, { path: "booking/mobile" }],
      screens: [
        { path: "screens/booking/mobile/start.html", page: "booking/mobile" },
        { path: "screens/overview.html", page: "" },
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
  ["a screen without a page", { pages: [], screens: [{ path: "screens/a.html" }] }],
  ["a screen with a path that is not text", { pages: [], screens: [{ path: 1, page: "" }] }],
  ["a null screen", { pages: [], screens: [null] }],
])("rejects %s", (_name, value) => {
  expect(isDesignFolderSnapshot(value)).toBe(false);
});
