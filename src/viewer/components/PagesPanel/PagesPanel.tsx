import { isInPage, pageName, rootPagePath, screensFolder } from "../../../design/pages";
import type { ScreenRecord, WorkspaceSnapshot } from "../../../design/snapshot";
import type { SubscribeToChanges } from "../../hooks/useDesignChanges";
import { LucideIcon } from "../LucideIcon";
import { provisionalScreenName, useScreenNames } from "./useScreenNames";

interface PagesPanelProps {
  snapshot: WorkspaceSnapshot;
  /** Design-folder changes. A screen's name is read again when its source changes. */
  subscribe: SubscribeToChanges;
  /** The chosen page path, or `null` for All pages. */
  selectedPage: string | null;
  /** The path of the focused screen, if any. */
  focusedScreen: string | null;
  /** False when the panel is collapsed to its header button. */
  open: boolean;
  onToggle(): void;
  onSelectPage(page: string | null): void;
  onFocusScreen(screen: ScreenRecord): void;
}

interface PageEntry {
  path: string;
  depth: number;
}

/**
 * Lists All pages, every folder page in tree order with its direct screens,
 * and then root-level screens as Uncategorized. Empty pages stay listed.
 * The header button collapses the panel. Collapsing never changes the canvas view.
 */
export function PagesPanel({
  snapshot,
  subscribe,
  selectedPage,
  focusedScreen,
  open,
  onToggle,
  onSelectPage,
  onFocusScreen,
}: PagesPanelProps) {
  const names = useScreenNames(snapshot.screens, subscribe);
  const entries: PageEntry[] = snapshot.pages.map((page) => ({ path: page.path, depth: page.path.split("/").length - 1 }));
  if (snapshot.screens.some((screen) => screen.page === rootPagePath)) entries.push({ path: rootPagePath, depth: 0 });

  const pageRow = (label: string, page: string | null, depth: number) => {
    const count = snapshot.screens.filter((screen) => page === null || isInPage(screen.page, page)).length;
    return (
      <button
        type="button"
        className="folder-row"
        aria-label={`${label}, ${count} ${count === 1 ? "screen" : "screens"}`}
        aria-current={selectedPage === page ? "page" : undefined}
        title={page === null ? undefined : [screensFolder, page].filter(Boolean).join("/")}
        style={{ paddingLeft: 8 + depth * 12 }}
        onClick={() => onSelectPage(page)}
      >
        <span className="folder-icon">
          <LucideIcon name={page === null ? "layout-grid" : "folder"} />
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
        {pageRow("All pages", null, 0)}
        {entries.map((entry) => (
          <div key={entry.path} className="page-entry">
            {pageRow(pageName(entry.path), entry.path, entry.depth)}
            {snapshot.screens
              .filter((screen) => screen.page === entry.path)
              .map((screen) => (
                <button
                  key={screen.path}
                  type="button"
                  className="screen-row"
                  aria-current={focusedScreen === screen.path ? "true" : undefined}
                  title={screen.path}
                  style={{ paddingLeft: 29 + entry.depth * 12 }}
                  onClick={() => onFocusScreen(screen)}
                >
                  <span className="folder-icon">
                    <LucideIcon name="file-text" />
                  </span>
                  <span className="row-name">{names.get(screen.path) ?? provisionalScreenName(screen.path)}</span>
                </button>
              ))}
          </div>
        ))}
      </nav>
    </aside>
  );
}
