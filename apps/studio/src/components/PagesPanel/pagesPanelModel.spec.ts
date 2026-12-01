import { expect, test } from "vitest";
import { pageRows } from "./pagesPanelModel";

test("lists only pages, with nested counts, exact screen lists, names, and root-last navigation", () => {
  const screen = (path: string, page: string, name: string) => ({ path, page, name });
  const screens = [screen("screens/booking/a.html", "booking", "Custom name"), screen("screens/booking/mobile/sign-in.html", "booking/mobile", "Sign in"), screen("screens/booking-flow/b.html", "booking-flow", "B"), screen("screens/root.html", "", "Root")];
  const rows = pageRows({ pages: [{ path: "booking" }, { path: "booking/mobile" }, { path: "booking-flow" }], screens }, new Set());
  expect(rows.map((entry) => entry.row.label)).toEqual(["Booking", "Mobile", "Booking flow", "Uncategorized"]);
  expect(rows.map((entry) => entry.row.count)).toEqual([2, 1, 1, 1]);
  expect(rows[0]?.screens.map((entry) => entry.name)).toEqual(["Custom name"]);
  expect(rows[1]).toMatchObject({ row: { paddingLeft: 20, title: "screens/booking/mobile", ariaLabel: "Mobile, 1 screen" }, screens: [{ name: "Sign in", paddingLeft: 41 }] });
  expect(rows.at(-1)).toMatchObject({ row: { page: "", title: "screens", ariaLabel: "Uncategorized, 1 screen" }, screens: [{ name: "Root", paddingLeft: 29 }] });
  expect(pageRows({ pages: [], screens: [] }, new Set())).toEqual([]);
});

test("a collapsed page keeps its row and count, hides only its own screens, and keeps nested pages", () => {
  const screens = [
    { path: "screens/booking/a.html", page: "booking", name: "A" },
    { path: "screens/booking/mobile/b.html", page: "booking/mobile", name: "B" },
  ];
  const data = { pages: [{ path: "booking" }, { path: "booking/mobile" }, { path: "drafts" }], screens };
  const rows = pageRows(data, new Set(["booking", "drafts"]));
  expect(rows.map((entry) => entry.row.label)).toEqual(["Booking", "Mobile", "Drafts"]);
  expect(rows[0]).toMatchObject({ row: { count: 2, screenList: { expanded: false, label: "Screens in Booking" } }, screens: [] });
  expect(rows[1]).toMatchObject({ row: { screenList: { expanded: true, label: "Screens in Mobile" } }, screens: [{ name: "B" }] });
  expect(rows.slice(0, 2).map((entry) => entry.row.screenList?.left)).toEqual([3, 15]);
  // A page with no screens of its own has no list to collapse.
  expect(rows[2]?.row.screenList).toBeUndefined();
  expect(pageRows(data, new Set())[0]?.row.screenList).toEqual({ expanded: true, label: "Screens in Booking", left: 3 });
  // A page added after the choices were saved has no choice, so it starts expanded.
  const added = { ...data, pages: [...data.pages, { path: "checkout" }], screens: [...screens, { path: "screens/checkout/pay.html", page: "checkout", name: "Pay" }] };
  expect(pageRows(added, new Set(["booking", "drafts"])).at(-1)).toMatchObject({ row: { label: "Checkout", screenList: { expanded: true } }, screens: [{ name: "Pay" }] });
});
