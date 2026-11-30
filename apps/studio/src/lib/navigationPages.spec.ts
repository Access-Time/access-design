import { expect, test } from "vitest";
import { navigationPages } from "./navigationPages";

test("lists page folders in snapshot order, then the root page while it has screens", () => {
  const pages = [{ path: "booking" }, { path: "booking/mobile" }, { path: "drafts" }];
  expect(navigationPages({ pages, screens: [{ path: "screens/a.html", page: "" }] })).toEqual(["booking", "booking/mobile", "drafts", ""]);
  expect(navigationPages({ pages, screens: [{ path: "screens/booking/b.html", page: "booking" }] })).toEqual(["booking", "booking/mobile", "drafts"]);
  expect(navigationPages({ pages: [], screens: [{ path: "screens/a.html", page: "" }] })).toEqual([""]);
  expect(navigationPages({ pages: [], screens: [] })).toEqual([]);
});
