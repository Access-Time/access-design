import { expect, test } from "vitest";
import { pageRows } from "./pagesPanelModel";

test("builds nested counts, exact screen lists, names, and root-last navigation", () => {
  const screen = (path: string, page: string, name: string) => ({ path, page, metadata: { name, size: {}, diagnostics: [] } });
  const screens = [screen("screens/booking/a.html", "booking", "Custom name"), screen("screens/booking/mobile/sign-in.html", "booking/mobile", "Sign in"), screen("screens/booking-flow/b.html", "booking-flow", "B"), screen("screens/root.html", "", "Root")];
  const model = pageRows({ pages: [{ path: "booking" }, { path: "booking/mobile" }, { path: "booking-flow" }], screens });
  expect(model.allPages).toMatchObject({ count: 4, page: null, title: undefined, ariaLabel: "All pages, 4 screens", icon: "layout-grid" });
  expect(model.entries.map((entry) => entry.row.count)).toEqual([2, 1, 1, 1]);
  expect(model.entries[0]?.screens.map((entry) => entry.name)).toEqual(["Custom name"]);
  expect(model.entries[1]).toMatchObject({ row: { paddingLeft: 20, title: "screens/booking/mobile", ariaLabel: "Mobile, 1 screen" }, screens: [{ name: "Sign in", paddingLeft: 41 }] });
  expect(model.entries.at(-1)?.row.page).toBe("");
  expect(pageRows({ pages: [], screens: [] }).entries).toEqual([]);
});
