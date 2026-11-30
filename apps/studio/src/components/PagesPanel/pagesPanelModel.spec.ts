import { expect, test } from "vitest";
import { pageRows, provisionalScreenName } from "./pagesPanelModel";

test("lists only pages, with nested counts, exact screen lists, names, and root-last navigation", () => {
  const screens = [{ path: "screens/booking/a.html", page: "booking" }, { path: "screens/booking/mobile/sign-in.html", page: "booking/mobile" }, { path: "screens/booking-flow/b.html", page: "booking-flow" }, { path: "screens/root.html", page: "" }];
  const rows = pageRows({ pages: [{ path: "booking" }, { path: "booking/mobile" }, { path: "booking-flow" }], screens }, new Map([["screens/booking/a.html", "Custom name"]]));
  expect(rows.map((entry) => entry.row.label)).toEqual(["Booking", "Mobile", "Booking flow", "Uncategorized"]);
  expect(rows.map((entry) => entry.row.count)).toEqual([2, 1, 1, 1]);
  expect(rows[0]?.screens.map((entry) => entry.name)).toEqual(["Custom name"]);
  expect(rows[1]).toMatchObject({ row: { paddingLeft: 20, title: "screens/booking/mobile", ariaLabel: "Mobile, 1 screen" }, screens: [{ name: "Sign in", paddingLeft: 41 }] });
  expect(rows.at(-1)).toMatchObject({ row: { page: "", title: "screens", ariaLabel: "Uncategorized, 1 screen" }, screens: [{ name: "Root", paddingLeft: 29 }] });
  expect(pageRows({ pages: [], screens: [] }, new Map())).toEqual([]);
  expect(provisionalScreenName("screens/my-screen.HTML")).toBe("My screen");
});
