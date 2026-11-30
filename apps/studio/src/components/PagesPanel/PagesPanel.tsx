import { pageRows, type PageEntry } from "./pagesPanelModel";
import type { DesignFolderSnapshot, ScreenRecord } from "@access-design/shared/snapshot";
import type { DesignChangeFeed } from "../../lib/designChangeFeed";
import { LucideIcon } from "../LucideIcon";
import { useScreenNames } from "./useScreenNames";

interface PagesPanelProps {
  snapshot: DesignFolderSnapshot;
  changes: DesignChangeFeed;
  /** The shown page path, or `null` when there is none. */
  selectedPage: string | null;
  focusedScreen: string | null;
  open: boolean;
  onToggle(): void;
  onSelectPage(page: string): void;
  onFocusScreen(screen: ScreenRecord): void;
}

export function PagesPanel({
  snapshot,
  changes,
  selectedPage,
  focusedScreen,
  open,
  onToggle,
  onSelectPage,
  onFocusScreen,
}: PagesPanelProps) {
  const names = useScreenNames(snapshot.screens, changes);
  const entries = pageRows(snapshot, names);

  const pageRow = (row: PageEntry["row"]) => {
    const { label, page, count, ariaLabel, title, paddingLeft } = row;
    return (
      <button
        type="button"
        className="folder-row"
        aria-label={ariaLabel}
        aria-current={selectedPage === page ? "page" : undefined}
        title={title}
        style={{ paddingLeft }}
        onClick={() => onSelectPage(page)}
      >
        <span className="folder-icon">
          <LucideIcon name="folder" />
        </span>
        <span className="row-name">{label}</span>
        <span className="count">{count}</span>
      </button>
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
      </div>
      <nav className="page-list" aria-label="Folder pages">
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
