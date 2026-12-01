import { useState } from "react";
import type { DesignFolderData } from "@access-design/shared/snapshot";
import { navigationPages } from "../../lib/navigationPages";
import { expandPage, readCollapsedPages, saveCollapsedPages, toggleCollapsedPage } from "./screenLists";

const openLocalStorage = () => window.localStorage;

/**
 * Connects the collapsed screen lists to browser storage under `storageKey`.
 * The choices stay in memory when the storage fails, so the controls keep
 * working for this visit. Selecting a page also expands its list.
 */
export function useScreenLists(storageKey: string, data: DesignFolderData, onSelectPage: (page: string) => void) {
  const [collapsedPages, setCollapsedPages] = useState(() => readCollapsedPages(openLocalStorage, storageKey));

  const apply = (next: ReadonlySet<string>): void => {
    if (next === collapsedPages) return;
    setCollapsedPages(next);
    saveCollapsedPages(openLocalStorage, storageKey, next, navigationPages(data));
  };

  const toggleScreenList = (page: string): void => apply(toggleCollapsedPage(collapsedPages, page));
  const selectPage = (page: string): void => {
    apply(expandPage(collapsedPages, page));
    onSelectPage(page);
  };

  return { collapsedPages, toggleScreenList, selectPage };
}
