import { useState } from "react";
import type { DesignFolderData } from "@access-design/shared/snapshot";
import { navigationPages } from "../../lib/navigationPages";
import { readCollapsedPages, saveCollapsedPages, toggleCollapsedPage } from "./screenLists";

const openLocalStorage = () => window.localStorage;

/**
 * Connects the collapsed screen lists to browser storage under `storageKey`.
 * The choices stay in memory when the storage fails, so the controls keep
 * working for this visit.
 */
export function useScreenLists(storageKey: string, data: DesignFolderData) {
  const [collapsedPages, setCollapsedPages] = useState(() => readCollapsedPages(openLocalStorage, storageKey));

  const toggleScreenList = (page: string): void => {
    const next = toggleCollapsedPage(collapsedPages, page);
    setCollapsedPages(next);
    saveCollapsedPages(openLocalStorage, storageKey, next, navigationPages(data));
  };

  return { collapsedPages, toggleScreenList };
}
