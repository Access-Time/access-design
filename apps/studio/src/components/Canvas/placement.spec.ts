import { expect, test } from "vitest";
import { placeScreens } from "./placement";

test("places sorted pages and screens with resolved widths and root last", () => {
  const screens = [{ path: "screens/root.html", page: "" }, { path: "screens/b/z.html", page: "b" }, { path: "screens/a/2.html", page: "a" }, { path: "screens/a/1.html", page: "a" }];
  const groups = placeScreens(screens, (screen) => screen.path.includes("1.html") ? 200 : 300);
  expect(groups.map((group) => group.page)).toEqual(["a", "b", ""]);
  expect(groups.flatMap((group) => group.screens.map((screen) => [screen.screen.path, screen.x, screen.width]))).toEqual([
    ["screens/a/1.html", 40, 200], ["screens/a/2.html", 330, 300], ["screens/b/z.html", 720, 300], ["screens/root.html", 1110, 300],
  ]);
  expect(groups[0]).toMatchObject({ labelX: 40, labelY: 32 });
  expect(screens[0]?.page).toBe("");
  expect(placeScreens([], () => 1)).toEqual([]);
});
