import { expect, test } from "vitest";
import { exportedPages, selectScreens } from "./selectScreens.js";

const mobile = { path: "screens/sign-in/mobile.html", page: "sign-in", name: "Sign in" };
const desktop = { path: "screens/sign-in/desktop.html", page: "sign-in", name: "Sign in" };
const home = { path: "screens/home.html", page: "", name: "Home" };
const screens = [mobile, desktop, home];

test("mixes paths and names while selecting each screen once", () => {
  expect(selectScreens(screens, ["Home", mobile.path, home.path])).toEqual([home, mobile]);
});

test("uses a path in preference to a screen whose title matches that path", () => {
  expect(selectScreens([...screens, { ...desktop, name: mobile.path }], [mobile.path])).toEqual([mobile]);
});

test("reports each matching path for an ambiguous name", () => {
  expect(() => selectScreens(screens, ["Sign in"]))
    .toThrow('Screen name "Sign in" is ambiguous. Use one of these paths: screens/sign-in/mobile.html, screens/sign-in/desktop.html.');
});

test("reports an unmatched selector", () => {
  expect(() => selectScreens(screens, ["sign in"])).toThrow('No screen matches "sign in".');
});

test("keeps the pages that hold a selected screen, with each ancestor and without sibling prefixes", () => {
  const pages = ["booking", "booking/mobile", "booking-flow", "empty", "sign-in", "sign-in/reset", "sign-in/reset/mobile"].map((path) => ({ path }));
  const selected = [
    { path: "screens/booking/mobile/a.html", page: "booking/mobile" },
    { path: "screens/sign-in/reset/mobile/b.html", page: "sign-in/reset/mobile" },
    home,
  ];
  expect(exportedPages(pages, selected).map(({ path }) => path)).toEqual([
    "booking", "booking/mobile", "sign-in", "sign-in/reset", "sign-in/reset/mobile",
  ]);
  expect(exportedPages(pages, [home])).toEqual([]);
  expect(exportedPages([], selected)).toEqual([]);
});
