import { expect, test } from "vitest";
import { screenAttribute } from "./screenAttribute.js";

// The agent skill tells agents to select `[data-ad-screen="..."]`, and `styles.css`
// stops Studio rules at the same literal, so the name is an external contract.
test("the screen attribute keeps the name that the agent skill and Studio styles use", () => {
  expect(screenAttribute).toBe("data-ad-screen");
});
