import { pageRows, type PageEntry } from "./pagesPanelModel";
import type { DesignFolderData, ScreenRecord } from "@access-design/shared/snapshot";
import { LucideIcon } from "../LucideIcon";
import { useScreenLists } from "./useScreenLists";
import { usePagesSearch } from "./usePagesSearch";
import { PageButton } from "./PageButton";

interface PagesPanelProps {
  data: DesignFolderData;
  /** The shown page path, or `null` when there is none. */
  selectedPage: string | null;
  focusedScreen: string | null;
  open: boolean;
  /** Where the collapsed screen lists of this design folder are stored. */
  screenListsKey?: string;
  onToggle(): void;
  onSelectPage(page: string): void;
  onShowAllScreens?(): void;
  onFocusScreen(screen: ScreenRecord): void;
}

export function PagesPanel({
  data,
  selectedPage,
  focusedScreen,
  open,
  screenListsKey,
  onToggle,
  onSelectPage,
  onShowAllScreens,
  onFocusScreen,
}: PagesPanelProps) {
  const { query, searching, fieldRef, changeQuery, onFieldKeyDown } = usePagesSearch(open, onToggle);
  const { collapsedPages, allPages, toggleScreenList, toggleAllPages, selectPage } = useScreenLists(screenListsKey, data, searching, onSelectPage);
  const entries = pageRows(data, collapsedPages, query);

  const pageRow = (row: PageEntry["row"]) => {
    const { label, page, count, ariaLabel, title, paddingLeft, screenList } = row;
    return (
      <div className="page-row">
        {screenList && (
          <button
            type="button"
            className="screen-list-toggle"
            aria-label={screenList.label}
            aria-expanded={screenList.expanded}
            title={screenList.label}
            style={{ left: screenList.left }}
            onClick={(event) => toggleScreenList(page, event.altKey)}
          >
            <LucideIcon name={screenList.expanded ? "chevron-down" : "chevron-right"} />
          </button>
        )}
        <PageButton
          label={label}
          current={selectedPage === page}
          accessibleName={ariaLabel}
          count={count}
          title={title}
          paddingLeft={paddingLeft}
          onSelect={() => selectPage(page)}
        />
      </div>
    );
  };

  return (
    <aside className={open ? "floating page-panel" : "floating page-panel collapsed"} aria-label="Page navigation">
      <div className="panel-heading">
        <button
          type="button"
          aria-label={open ? "Collapse pages panel" : "Expand pages panel"}
          aria-expanded={open}
          onClick={onToggle}
        >
          <LucideIcon name="panel-left" />
        </button>
        <strong>Pages</strong>
        {allPages && !searching && (
          <button type="button" className="collapse-all" aria-label={allPages.label} title={allPages.label} onClick={toggleAllPages}>
            <LucideIcon name={allPages.icon} />
          </button>
        )}
      </div>
      <div className="page-search">
        <LucideIcon name="search" />
        <input
          ref={fieldRef}
          type="search"
          placeholder="Search"
          aria-label="Search pages and screens"
          aria-keyshortcuts="/"
          title="Search pages and screens (/)"
          autoComplete="off"
          spellCheck={false}
          value={query}
          onChange={changeQuery}
          onKeyDown={onFieldKeyDown}
        />
      </div>
      <nav className="page-list" aria-label="Folder pages">
        {searching && entries.length === 0 && <p className="page-search-empty" role="status">No pages or screens match.</p>}
        {onShowAllScreens && !searching && (
          <PageButton label="All screens" current={selectedPage === null} onSelect={onShowAllScreens} />
        )}
        {entries.map((entry) => (
          <div key={entry.row.page} className="page-entry">
            {pageRow(entry.row)}
            {entry.screens.map(({ screen, name, paddingLeft }) => (
              <button
                key={screen.path}
                type="button"
                className="screen-row"
                aria-current={focusedScreen === screen.path ? "true" : undefined}
                title={screen.path}
                style={{ paddingLeft }}
                onClick={() => onFocusScreen(screen)}
              >
                <span className="tree-slot" />
                <span className="folder-icon">
                  <LucideIcon name="file-text" />
                </span>
                <span className="row-name">{name}</span>
              </button>
            ))}
          </div>
        ))}
      </nav>
    </aside>
  );
}
