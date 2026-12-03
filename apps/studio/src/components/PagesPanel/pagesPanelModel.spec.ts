import { expect, test } from "vitest";
import { collapseAllControl, collapsiblePages, pageRows } from "./pagesPanelModel";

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

test("a collapsed page keeps its row and count, and hides its screens and its nested pages", () => {
  const screens = [
    { path: "screens/booking/a.html", page: "booking", name: "A" },
    { path: "screens/booking/mobile/b.html", page: "booking/mobile", name: "B" },
    { path: "screens/booking/mobile/ios/c.html", page: "booking/mobile/ios", name: "C" },
    { path: "screens/booking-flow/d.html", page: "booking-flow", name: "D" },
  ];
  const data = { pages: [{ path: "booking" }, { path: "booking/mobile" }, { path: "booking/mobile/ios" }, { path: "booking-flow" }, { path: "drafts" }], screens };
  const rows = pageRows(data, new Set(["booking"]));
  // A sibling with a similar prefix is not nested, so it stays listed.
  expect(rows.map((entry) => entry.row.label)).toEqual(["Booking", "Booking flow", "Drafts"]);
  expect(rows[0]).toMatchObject({ row: { count: 3, screenList: { expanded: false, label: "Screens in Booking", left: 3 } }, screens: [] });
  // A page with no screens and no nested pages has nothing to collapse.
  expect(rows[2]?.row.screenList).toBeUndefined();

  // A nested page keeps its own choice while an ancestor hides it.
  const nested = pageRows(data, new Set(["booking/mobile"]));
  expect(nested.map((entry) => entry.row.label)).toEqual(["Booking", "Mobile", "Booking flow", "Drafts"]);
  expect(nested[1]).toMatchObject({ row: { screenList: { expanded: false, left: 15 } }, screens: [] });
  expect(pageRows(data, new Set(["booking", "booking/mobile"])).map((entry) => entry.row.label)).toEqual(["Booking", "Booking flow", "Drafts"]);
  expect(pageRows(data, new Set()).map((entry) => entry.row.label)).toEqual(["Booking", "Mobile", "Ios", "Booking flow", "Drafts"]);

  // A page added after the choices were saved has no choice, so it starts expanded.
  const added = { ...data, pages: [...data.pages, { path: "checkout" }], screens: [...screens, { path: "screens/checkout/pay.html", page: "checkout", name: "Pay" }] };
  expect(pageRows(added, new Set(["booking"])).at(-1)).toMatchObject({ row: { label: "Checkout", screenList: { expanded: true } }, screens: [{ name: "Pay" }] });
});

test("a page with only nested pages has an arrow, and collapsing it hides the whole subtree", () => {
  const screens = [
    { path: "screens/tutor/library/a.html", page: "tutor/library", name: "A" },
    { path: "screens/tutor/chat/b.html", page: "tutor/chat", name: "B" },
    { path: "screens/app/c.html", page: "app", name: "C" },
  ];
  const data = { pages: [{ path: "app" }, { path: "tutor" }, { path: "tutor/chat" }, { path: "tutor/library" }], screens };
  const expanded = pageRows(data, new Set());
  expect(expanded[1]).toMatchObject({ row: { label: "Tutor", count: 2, screenList: { expanded: true, label: "Screens in Tutor", left: 3 } }, screens: [] });
  const collapsed = pageRows(data, new Set(["tutor"]));
  expect(collapsed.map((entry) => entry.row.label)).toEqual(["App", "Tutor"]);
  expect(collapsed[1]).toMatchObject({ row: { count: 2, screenList: { expanded: false } }, screens: [] });
});

test("only pages with screens or nested pages can collapse, in navigation order", () => {
  const screens = [
    { path: "screens/tutor/chat/b.html", page: "tutor/chat", name: "B" },
    { path: "screens/root.html", page: "", name: "Root" },
  ];
  expect(collapsiblePages({ pages: [{ path: "drafts" }, { path: "tutor" }, { path: "tutor/chat" }, { path: "tutor/empty" }], screens })).toEqual(["tutor", "tutor/chat", ""]);
  expect(collapsiblePages({ pages: [{ path: "drafts" }], screens: [] })).toEqual([]);
});

test("the header control collapses all pages while any page is expanded, and expands them when none is", () => {
  const data = {
    pages: [{ path: "booking" }, { path: "booking/mobile" }, { path: "drafts" }],
    screens: [{ path: "screens/booking/mobile/a.html", page: "booking/mobile", name: "A" }],
  };
  expect(collapseAllControl(data, new Set())).toEqual({ collapse: true, label: "Collapse all pages", icon: "chevrons-down-up", pages: ["booking", "booking/mobile"] });
  // A nested page that is still expanded counts, even when its parent hides it.
  expect(collapseAllControl(data, new Set(["booking"]))).toMatchObject({ collapse: true, label: "Collapse all pages" });
  // Drafts cannot collapse, so it does not keep the control on "Collapse all pages".
  expect(collapseAllControl(data, new Set(["booking", "booking/mobile"]))).toEqual({ collapse: false, label: "Expand all pages", icon: "chevrons-up-down", pages: ["booking", "booking/mobile"] });
  // With nothing to collapse there is no control.
  expect(collapseAllControl({ pages: [{ path: "drafts" }], screens: [] }, new Set())).toBeUndefined();
});

const searchData = {
  pages: [{ path: "booking" }, { path: "booking/mobile" }, { path: "booking-flow" }, { path: "checkout" }, { path: "checkout/mobile" }, { path: "drafts" }],
  screens: [
    { path: "screens/booking/choose.html", page: "booking", name: "Choose a space" },
    { path: "screens/booking/reserve.html", page: "booking", name: "Reserve a desk" },
    { path: "screens/booking/mobile/sign-in.html", page: "booking/mobile", name: "Sign in" },
    { path: "screens/booking-flow/overview.html", page: "booking-flow", name: "Flow overview" },
    { path: "screens/checkout/pay.html", page: "checkout", name: "Pay" },
    { path: "screens/checkout/mobile/pay.html", page: "checkout/mobile", name: "Pay on mobile" },
    { path: "screens/about.html", page: "", name: "About" },
  ],
};

const listed = (rows: ReturnType<typeof pageRows>) => rows.map((entry) => [entry.row.page, entry.screens.map((screen) => screen.name)]);

test("a search lists a page that matches by name with all its screens, also those of nested pages, case-insensitive", () => {
  expect(listed(pageRows(searchData, new Set(), "DRAFTS"))).toEqual([["drafts", []]]);
  // Booking includes the screens of Booking / Mobile, but not those of the sibling Booking flow.
  expect(listed(pageRows(searchData, new Set(["booking", "booking/mobile"]), "bookinG"))).toEqual([
    ["booking", ["Choose a space", "Reserve a desk"]],
    ["booking/mobile", ["Sign in"]],
    ["booking-flow", ["Flow overview"]],
  ]);
  expect(listed(pageRows(searchData, new Set(), "flow"))).toEqual([["booking-flow", ["Flow overview"]]]);
  // Uncategorized is the label of the root page, so it matches too.
  expect(listed(pageRows(searchData, new Set(), "uncat"))).toEqual([["", ["About"]]]);
});

test("a search lists a matching screen under its page row, also when the page is collapsed", () => {
  const collapsed = new Set(["booking", "checkout"]);
  // Only the matching screens of the page show, and a match can be anywhere in the name.
  expect(listed(pageRows(searchData, collapsed, "a desk"))).toEqual([["booking", ["Reserve a desk"]]]);
  expect(listed(pageRows(searchData, collapsed, "PAY"))).toEqual([["checkout", ["Pay"]], ["checkout/mobile", ["Pay on mobile"]]]);
});

test("a search keeps the ancestor rows of a nested match, without their screens", () => {
  expect(listed(pageRows(searchData, new Set(), "sign"))).toEqual([["booking", []], ["booking/mobile", ["Sign in"]]]);
  // Two nested pages with the same name stay apart under their own parents.
  expect(listed(pageRows(searchData, new Set(["booking"]), "mobile"))).toEqual([
    ["booking", []],
    ["booking/mobile", ["Sign in"]],
    ["checkout", []],
    ["checkout/mobile", ["Pay on mobile"]],
  ]);
  // A sibling with a similar prefix is not an ancestor.
  expect(listed(pageRows(searchData, new Set(), "overview"))).toEqual([["booking-flow", ["Flow overview"]]]);
});

test("search rows have no screen list arrows, and an empty or blank query shows the tree", () => {
  const collapsed = new Set(["booking"]);
  expect(pageRows(searchData, collapsed, "sign").map((entry) => entry.row.screenList)).toEqual([undefined, undefined]);
  // The page count stays the number of screens in the page, not the number of matches.
  expect(pageRows(searchData, collapsed, "desk")[0]?.row).toMatchObject({ count: 3, ariaLabel: "Booking, 3 screens" });
  expect(pageRows(searchData, collapsed, "zzz")).toEqual([]);
  expect(pageRows(searchData, collapsed, "  ")).toEqual(pageRows(searchData, collapsed));
  expect(pageRows(searchData, collapsed, "")).toEqual(pageRows(searchData, collapsed));
  expect(pageRows(searchData, collapsed).map((entry) => entry.row.page)).toEqual(["booking", "booking-flow", "checkout", "checkout/mobile", "drafts", ""]);
});
