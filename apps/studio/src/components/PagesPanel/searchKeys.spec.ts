import { expect, test } from "vitest";
import { searchFieldEscape } from "./searchKeys";

test("Escape in the search field clears a query, and leaves an empty field", () => {
  expect(searchFieldEscape("Escape", "pay")).toBe("clear");
  // Only spaces still count as text to clear.
  expect(searchFieldEscape("Escape", " ")).toBe("clear");
  expect(searchFieldEscape("Escape", "")).toBe("leave");
  expect(searchFieldEscape("Enter", "pay")).toBeUndefined();
  expect(searchFieldEscape("/", "")).toBeUndefined();
});
