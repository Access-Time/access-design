import { expect, test } from "vitest";
import { knownScreenPaths } from "./knownScreenPaths";

test("lists the screen paths of the data and reuses the set for the same data", () => {
  const data = { pages: [{ path: "booking" }], screens: [{ path: "screens/booking/a.html", page: "booking", name: "A" }] };
  const paths = knownScreenPaths(data);
  expect([...paths]).toEqual(["screens/booking/a.html"]);
  expect(knownScreenPaths(data)).toBe(paths);
  expect([...knownScreenPaths({ ...data, screens: [] })]).toEqual([]);
});
