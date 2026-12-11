import { expect, test } from "vitest";
import { removedElementNames } from "./removedElements.js";

// Studio joins the names into a CSS selector. CLI validation compares them with
// the lower-case tag names from parse5. Both must remove the same active content.

test("names are distinct lower-case tag names, so the Studio selector and CLI validation match the same elements", () => {
  for (const name of removedElementNames) expect(name).toMatch(/^[a-z]+$/);
  expect(new Set(removedElementNames).size).toBe(removedElementNames.length);
});

test("removes the elements that run code, load another document, or change how the screen resolves URLs", () => {
  expect(removedElementNames).toEqual(expect.arrayContaining([
    "script",
    "iframe",
    "frame",
    "frameset",
    "object",
    "embed",
    "portal",
    "base",
    "meta",
  ]));
});
