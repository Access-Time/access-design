import { expect, test } from "vitest";
import { checkRootSize } from "./rootSize.js";

const check = (value: string) => checkRootSize({ property: "width", value, position: undefined });

test.each(["0", "0px", "390.5px", "100%", "auto", "min-content", "calc(100% - 1rem)", "var(--size)", "390px !important", "/* size */ 20rem"])("accepts valid or dynamically resolved size %s", (value) => {
  expect(check(value)).toBeUndefined();
});
test.each(["-1px", "390", "12bananas", "wide", "390 px"])("rejects invalid size %s", (value) => {
  expect(check(value)).toMatchObject({ severity: "error", code: "invalid-css-size" });
});
test.each(["100vh", "20dvw", "50cqw", "2cqmin", "calc(100cqh - 2px)"])("warns about viewport-dependent size %s", (value) => {
  expect(check(value)).toMatchObject({ severity: "warning", code: "viewport-relative-css-size" });
});
