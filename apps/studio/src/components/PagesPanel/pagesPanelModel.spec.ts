import { expect, test } from "vitest";
import { pageRows, provisionalScreenName } from "./pagesPanelModel";

test("builds nested counts, exact screen lists, names, and root-last navigation", () => {
  const screens = [{ path: "screens/booking/a.html", page: "booking" }, { path: "screens/booking/mobile/sign-in.html", page: "booking/mobile" }, { path: "screens/booking-flow/b.html", page: "booking-flow" }, { path: "screens/root.html", page: "" }];
  const model = pageRows({ pages: [{ path: "booking" }, { path: "booking/mobile" }, { path: "booking-flow" }], screens }, new Map([["screens/booking/a.html", "Custom name"]]));
  expect(model.allPages).toMatchObject({ count: 4, page: null, title: undefined, ariaLabel: "All pages, 4 screens", icon: "layout-grid" });
  expect(model.entries.map((entry) => entry.row.count)).toEqual([2, 1, 1, 1]);
  expect(model.entries[0]?.screens.map((entry) => entry.name)).toEqual(["Custom name"]);
  expect(model.entries[1]).toMatchObject({ row: { paddingLeft: 20, title: "screens/booking/mobile", ariaLabel: "Mobile, 1 screen" }, screens: [{ name: "Sign in", paddingLeft: 41 }] });
  expect(model.entries.at(-1)?.row.page).toBe("");
  expect(pageRows({ pages: [], screens: [] }, new Map()).entries).toEqual([]);
  expect(provisionalScreenName("screens/my-screen.HTML")).toBe("My screen");
});
