import { isTextEntry } from "../../lib/textEntry";

export interface SearchShortcutEvent {
  key: string;
  defaultPrevented: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  target: unknown;
}

/**
 * `/` focuses the Pages panel search wherever keyboard focus is in Studio.
 * A text control keeps `/` for typing, and browser find (Cmd/Ctrl+F) stays
 * the browser's.
 */
export function shortcutFocusesSearch(event: SearchShortcutEvent): boolean {
  return (
    event.key === "/" &&
    !event.defaultPrevented &&
    !event.altKey &&
    !event.ctrlKey &&
    !event.metaKey &&
    !isTextEntry(event.target)
  );
}

/**
 * Escape in the search field clears its text. In an empty field, Escape
 * leaves the field, so that a next Escape can clear the focused screen.
 */
export function searchFieldEscape(key: string, query: string): "clear" | "leave" | undefined {
  if (key !== "Escape") return undefined;
  return query === "" ? "leave" : "clear";
}
