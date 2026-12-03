import { useState, type ChangeEvent, type KeyboardEvent } from "react";
import { isSearch } from "./pagesPanelModel";
import { searchFieldEscape } from "./searchKeys";

/**
 * Holds the Pages panel search query. Escape in the field clears it. The
 * query stays in memory and never changes the stored screen lists.
 */
export function usePagesSearch() {
  const [query, setQuery] = useState("");

  const changeQuery = (event: ChangeEvent<HTMLInputElement>): void => setQuery(event.target.value);
  const onFieldKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    const action = searchFieldEscape(event.key, query);
    if (action === undefined) return;
    event.preventDefault();
    if (action === "clear") setQuery("");
    else event.currentTarget.blur();
  };

  return { query, searching: isSearch(query), changeQuery, onFieldKeyDown };
}
