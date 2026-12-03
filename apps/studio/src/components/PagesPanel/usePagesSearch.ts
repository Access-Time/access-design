import { useEffect, useRef, useState, type ChangeEvent, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { isSearch } from "./pagesPanelModel";
import { searchFieldEscape, shortcutFocusesSearch } from "./searchKeys";

/**
 * Holds the Pages panel search query. `/` opens a collapsed panel and focuses
 * the field, and Escape in the field clears it. The query stays in memory and
 * never changes the stored screen lists.
 */
export function usePagesSearch(open: boolean, onToggle: () => void) {
  const [query, setQuery] = useState("");
  const fieldRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent): void => {
      if (!shortcutFocusesSearch(event)) return;
      event.preventDefault();
      // The field of a collapsed panel is not shown, so open the panel before focusing it.
      if (!open) flushSync(onToggle);
      fieldRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onToggle]);

  const changeQuery = (event: ChangeEvent<HTMLInputElement>): void => setQuery(event.target.value);
  const onFieldKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    const action = searchFieldEscape(event.key, query);
    if (action === undefined) return;
    event.preventDefault();
    if (action === "clear") setQuery("");
    else event.currentTarget.blur();
  };

  return { query, searching: isSearch(query), fieldRef, changeQuery, onFieldKeyDown };
}
