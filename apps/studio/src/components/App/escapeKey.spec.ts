import { expect, test } from "vitest";
import { escapeClearsFocus } from "./escapeKey";

const escape = { key: "Escape", defaultPrevented: false };

test("Escape clears focus from the canvas, a Pages panel button, or the page body", () => {
  expect(escapeClearsFocus({ ...escape, target: { tagName: "MAIN", isContentEditable: false } })).toBe(true);
  expect(escapeClearsFocus({ ...escape, target: { tagName: "BUTTON", isContentEditable: false } })).toBe(true);
  expect(escapeClearsFocus({ ...escape, target: { tagName: "BODY", isContentEditable: false } })).toBe(true);
  expect(escapeClearsFocus({ ...escape, target: null })).toBe(true);
});

test("other keys and an Escape that another handler used do not clear focus", () => {
  const target = { tagName: "MAIN", isContentEditable: false };
  expect(escapeClearsFocus({ ...escape, key: "Esc", target })).toBe(false);
  expect(escapeClearsFocus({ ...escape, key: "ArrowLeft", target })).toBe(false);
  expect(escapeClearsFocus({ ...escape, defaultPrevented: true, target })).toBe(false);
});

test("text inputs, text areas, selects, and editable content keep Escape", () => {
  expect(escapeClearsFocus({ ...escape, target: { tagName: "INPUT", isContentEditable: false } })).toBe(false);
  expect(escapeClearsFocus({ ...escape, target: { tagName: "textarea", isContentEditable: false } })).toBe(false);
  expect(escapeClearsFocus({ ...escape, target: { tagName: "SELECT", isContentEditable: false } })).toBe(false);
  expect(escapeClearsFocus({ ...escape, target: { tagName: "DIV", isContentEditable: true } })).toBe(false);
  expect(escapeClearsFocus({ ...escape, target: { tagName: "INPUTS", isContentEditable: false } })).toBe(true);
});
