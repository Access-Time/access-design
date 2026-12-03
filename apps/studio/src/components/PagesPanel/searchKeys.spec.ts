import { expect, test } from "vitest";
import { searchFieldEscape, shortcutFocusesSearch } from "./searchKeys";

const slash = { key: "/", defaultPrevented: false, altKey: false, ctrlKey: false, metaKey: false };

test("/ focuses the search from the canvas, a Pages panel button, or the page body", () => {
  expect(shortcutFocusesSearch({ ...slash, target: { tagName: "MAIN", isContentEditable: false } })).toBe(true);
  expect(shortcutFocusesSearch({ ...slash, target: { tagName: "BUTTON", isContentEditable: false } })).toBe(true);
  expect(shortcutFocusesSearch({ ...slash, target: null })).toBe(true);
});

test("/ in a text control, with a modifier, or used by another handler does not focus the search", () => {
  const target = { tagName: "MAIN", isContentEditable: false };
  expect(shortcutFocusesSearch({ ...slash, target: { tagName: "INPUT", isContentEditable: false } })).toBe(false);
  expect(shortcutFocusesSearch({ ...slash, target: { tagName: "DIV", isContentEditable: true } })).toBe(false);
  expect(shortcutFocusesSearch({ ...slash, metaKey: true, target })).toBe(false);
  expect(shortcutFocusesSearch({ ...slash, ctrlKey: true, target })).toBe(false);
  expect(shortcutFocusesSearch({ ...slash, altKey: true, target })).toBe(false);
  expect(shortcutFocusesSearch({ ...slash, defaultPrevented: true, target })).toBe(false);
  expect(shortcutFocusesSearch({ ...slash, key: "?", target })).toBe(false);
  expect(shortcutFocusesSearch({ ...slash, key: "f", metaKey: true, target })).toBe(false);
});

test("Escape in the search field clears a query, and leaves an empty field", () => {
  expect(searchFieldEscape("Escape", "pay")).toBe("clear");
  // Only spaces still count as text to clear.
  expect(searchFieldEscape("Escape", " ")).toBe("clear");
  expect(searchFieldEscape("Escape", "")).toBe("leave");
  expect(searchFieldEscape("Enter", "pay")).toBeUndefined();
  expect(searchFieldEscape("/", "")).toBeUndefined();
});
