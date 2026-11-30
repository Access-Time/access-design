import { expect, test } from "vitest";
import { pageRows } from "./pagesPanelModel";

test("lists only pages, with nested counts, exact screen lists, names, and root-last navigation", () => {
  const screen = (path: string, page: string, name: string) => ({ path, page, name });
  const screens = [screen("screens/booking/a.html", "booking", "Custom name"), screen("screens/booking/mobile/sign-in.html", "booking/mobile", "Sign in"), screen("screens/booking-flow/b.html", "booking-flow", "B"), screen("screens/root.html", "", "Root")];
  const rows = pageRows({ pages: [{ path: "booking" }, { path: "booking/mobile" }, { path: "booking-flow" }], screens });
  expect(rows.map((entry) => entry.row.label)).toEqual(["Booking", "Mobile", "Booking flow", "Uncategorized"]);
  expect(rows.map((entry) => entry.row.count)).toEqual([2, 1, 1, 1]);
  expect(rows[0]?.screens.map((entry) => entry.name)).toEqual(["Custom name"]);
  expect(rows[1]).toMatchObject({ row: { paddingLeft: 20, title: "screens/booking/mobile", ariaLabel: "Mobile, 1 screen" }, screens: [{ name: "Sign in", paddingLeft: 41 }] });
  expect(rows.at(-1)).toMatchObject({ row: { page: "", title: "screens", ariaLabel: "Uncategorized, 1 screen" }, screens: [{ name: "Root", paddingLeft: 29 }] });
  expect(pageRows({ pages: [], screens: [] })).toEqual([]);
});
