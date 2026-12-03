/**
 * Escape in the search field clears its text. In an empty field, Escape
 * leaves the field, so that a next Escape can clear the focused screen.
 */
export function searchFieldEscape(key: string, query: string): "clear" | "leave" | undefined {
  if (key !== "Escape") return undefined;
  return query === "" ? "leave" : "clear";
}
