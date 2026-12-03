import { expect, test } from "vitest";
import { isTextEntry } from "./textEntry";

test("text inputs, text areas, selects, and editable content are text entry", () => {
  expect(isTextEntry({ tagName: "INPUT", isContentEditable: false })).toBe(true);
  expect(isTextEntry({ tagName: "textarea", isContentEditable: false })).toBe(true);
  expect(isTextEntry({ tagName: "SELECT", isContentEditable: false })).toBe(true);
  expect(isTextEntry({ tagName: "DIV", isContentEditable: true })).toBe(true);
});

test("buttons, other elements, and missing targets are not text entry", () => {
  expect(isTextEntry({ tagName: "BUTTON", isContentEditable: false })).toBe(false);
  expect(isTextEntry({ tagName: "INPUTS", isContentEditable: false })).toBe(false);
  expect(isTextEntry({ tagName: 3 })).toBe(false);
  expect(isTextEntry(null)).toBe(false);
  expect(isTextEntry("INPUT")).toBe(false);
});
