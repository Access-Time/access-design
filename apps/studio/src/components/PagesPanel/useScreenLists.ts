import { useState } from "react";
import type { DesignFolderData } from "@access-design/shared/snapshot";
import { navigationPages } from "../../lib/navigationPages";
import { openLocalStorage } from "../../lib/preferenceStorage";
import { collapseAllControl, collapsiblePages } from "./pagesPanelModel";
import { collapsedAfterSelect, readCollapsedPages, saveCollapsedPages, setPagesCollapsed, toggleCollapsedPage, toggleWithNestedPages } from "./screenLists";

/**
 * Connects the collapsed screen lists to browser storage under `storageKey`.
 * The choices stay in memory when the storage fails, so the controls keep
 * working for this visit. Selecting a page also expands its list, except
 * while `searching`. With `withNestedPages`, as for an Alt-click, a toggle
 * also sets every nested page.
 */
export function useScreenLists(
  storageKey: string | undefined,
  data: DesignFolderData,
  searching: boolean,
  onSelectPage: (page: string) => void,
) {
  const [collapsedPages, setCollapsedPages] = useState<ReadonlySet<string>>(
    () => storageKey === undefined ? new Set() : readCollapsedPages(openLocalStorage, storageKey),
  );

  const apply = (next: ReadonlySet<string>): void => {
    if (next === collapsedPages) return;
    setCollapsedPages(next);
    if (storageKey !== undefined) saveCollapsedPages(openLocalStorage, storageKey, next, navigationPages(data));
  };

  const toggleScreenList = (page: string, withNestedPages: boolean): void =>
    apply(withNestedPages ? toggleWithNestedPages(collapsedPages, page, collapsiblePages(data)) : toggleCollapsedPage(collapsedPages, page));
  const allPages = collapseAllControl(data, collapsedPages);
  const toggleAllPages = (): void => {
    if (allPages) apply(setPagesCollapsed(collapsedPages, allPages.pages, allPages.collapse));
  };
  const selectPage = (page: string): void => {
    apply(collapsedAfterSelect(collapsedPages, page, searching));
    onSelectPage(page);
  };

  return { collapsedPages, allPages, toggleScreenList, toggleAllPages, selectPage };
}
