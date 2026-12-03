import { isInPage } from "@access-design/shared/pages";

/** The part of the Web Storage API that the screen list choices use. */
export interface PreferenceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * Returns the storage. It can throw, for example when the browser blocks
 * site data, so every use goes through a function.
 */
export type OpenStorage = () => PreferenceStorage;

const keyPrefix = "access-design:screen-lists:v1:";

/**
 * Names the stored choices of one design folder. A static entry document is
 * identified by its folder URL. Every local process serves its folder at the
 * root of the same default origin, so it also sends a design folder ID.
 */
export function screenListsKey(designFolderId: string | undefined, pathname: string): string {
  const folderUrl = pathname.slice(0, pathname.lastIndexOf("/") + 1);
  return keyPrefix + JSON.stringify([designFolderId ?? null, folderUrl]);
}

/** Reads the paths of pages whose screen lists are collapsed. Missing, invalid, or unavailable storage gives none. */
export function readCollapsedPages(openStorage: OpenStorage, key: string): ReadonlySet<string> {
  try {
    const stored: unknown = JSON.parse(openStorage().getItem(key) ?? "null");
    return new Set(isStoredChoices(stored) ? stored.collapsed : []);
  } catch {
    return new Set();
  }
}

export function toggleCollapsedPage(collapsed: ReadonlySet<string>, page: string): ReadonlySet<string> {
  const next = new Set(collapsed);
  if (!next.delete(page)) next.add(page);
  return next;
}

/**
 * Sets the page and every collapsible page nested in it to the opposite of the
 * page's current state. Other pages keep their choices.
 */
export function toggleWithNestedPages(
  collapsed: ReadonlySet<string>,
  page: string,
  collapsiblePages: readonly string[],
): ReadonlySet<string> {
  const subtree = [page, ...collapsiblePages.filter((other) => isInPage(other, page))];
  return setPagesCollapsed(collapsed, subtree, !collapsed.has(page));
}

/** Collapses or expands the given pages. Returns the same set when no page changes. */
export function setPagesCollapsed(collapsed: ReadonlySet<string>, pages: readonly string[], collapse: boolean): ReadonlySet<string> {
  if (pages.every((page) => collapsed.has(page) === collapse)) return collapsed;
  const next = new Set(collapsed);
  for (const page of pages) {
    if (collapse) next.add(page);
    else next.delete(page);
  }
  return next;
}

/** A selected page shows its screens. Returns the same set when the page is already expanded. */
export function expandPage(collapsed: ReadonlySet<string>, page: string): ReadonlySet<string> {
  if (!collapsed.has(page)) return collapsed;
  const next = new Set(collapsed);
  next.delete(page);
  return next;
}

/**
 * The choices after a page is selected. During a search they stay as stored,
 * so that clearing the search shows the tree as before.
 */
export function collapsedAfterSelect(collapsed: ReadonlySet<string>, page: string, searching: boolean): ReadonlySet<string> {
  return searching ? collapsed : expandPage(collapsed, page);
}

/**
 * Stores the collapsed pages that still exist. Returns `false` when the
 * storage is unavailable; the choices then last only for this visit.
 */
export function saveCollapsedPages(
  openStorage: OpenStorage,
  key: string,
  collapsed: ReadonlySet<string>,
  pages: readonly string[],
): boolean {
  const kept = pages.filter((page) => collapsed.has(page));
  try {
    const storage = openStorage();
    if (kept.length === 0) storage.removeItem(key);
    else storage.setItem(key, JSON.stringify({ collapsed: kept } satisfies StoredChoices));
    return true;
  } catch {
    return false;
  }
}

interface StoredChoices {
  collapsed: string[];
}

function isStoredChoices(value: unknown): value is StoredChoices {
  return (
    typeof value === "object" &&
    value !== null &&
    "collapsed" in value &&
    Array.isArray(value.collapsed) &&
    value.collapsed.every((page: unknown) => typeof page === "string")
  );
}
