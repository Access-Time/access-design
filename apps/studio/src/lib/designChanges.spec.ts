import { expect, test } from "vitest";
import { changeAffects } from "./designChanges";

test("matches exact paths, ancestors, descendants, case, and Unicode normalization", () => {
  expect(changeAffects("all", [])).toBe(true);
  expect(changeAffects([], ["screens"])).toBe(false);
  expect(changeAffects(["screens"], ["screens/a.html"])).toBe(true);
  expect(changeAffects(["screens/a.html"], ["screens"])).toBe(true);
  expect(changeAffects(["SCREENS/Café.html"], ["screens/Cafe\u0301.html"])).toBe(true);
  expect(changeAffects(["screens/booking-flow/a.html"], ["screens/booking"])).toBe(false);
  expect(changeAffects(["other"], ["screens"])).toBe(false);
});
