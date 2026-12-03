import { isInPage, pageName, screensFolder } from "@access-design/shared/pages";
import type { DesignFolderData, ScreenData } from "@access-design/shared/snapshot";
import { navigationPages } from "../../lib/navigationPages";
import type { LucideIconName } from "../LucideIcon";

export type PageEntry = ReturnType<typeof pageRows>[number];

/**
 * A collapsed page hides its screens and its nested pages, with their screens.
 * Its row and its count stay listed. A nested page keeps its own choice while
 * an ancestor hides it.
 *
 * A search `query` replaces the tree with the matches of `searchMatches`, and
 * ignores the collapsed pages.
 */
export function pageRows(data: DesignFolderData, collapsedPages: ReadonlySet<string>, query = "") {
  const pages = navigationPages(data);
  const matches = isSearch(query) ? searchMatches(data, pages, query) : undefined;
  const isHidden = (page: string) => [...collapsedPages].some((collapsed) => isNestedPage(page, collapsed));
  const listed = matches ? pages.filter((page) => matches.has(page)) : pages.filter((page) => !isHidden(page));
  return listed.map((page) => {
    const depth = page.split("/").length - 1;
    const label = pageName(page);
    const count = data.screens.filter((screen) => isInPage(screen.page, page)).length;
    const expanded = !collapsedPages.has(page);
    const shownScreens = matches?.get(page) ?? (expanded ? ownScreens(data, page) : []);
    const paddingLeft = 8 + depth * 12;
    return {
      row: {
        label,
        page,
        count,
        ariaLabel: `${label}, ${count} ${count === 1 ? "screen" : "screens"}`,
        title: [screensFolder, page].filter(Boolean).join("/"),
        paddingLeft,
        /**
         * The arrow for the page's screen list, or `undefined` when the page has no screens and no nested pages.
         * `left` centres the 24px `.screen-list-toggle` on the 14px `.tree-slot` that starts the row (see styles.css).
         */
        screenList: !matches && canCollapse(data, pages, page) ? { expanded, label: `Screens in ${label}`, left: paddingLeft - 5 } : undefined,
      },
      screens: shownScreens.map((screen) => ({
        screen,
        name: screen.name,
        paddingLeft: 29 + depth * 12,
      })),
    };
  });
}

export function isSearch(query: string): boolean {
  return query.trim() !== "";
}

/**
 * The pages that a search lists, each with the screens it shows. Page labels
 * and screen names match when they contain the query, ignoring case. A page
 * that matches shows all its screens: its own and those of its nested pages.
 * Another page shows its matching screens. The ancestors of a listed page show
 * without screens, so that the tree stays readable.
 */
function searchMatches(data: DesignFolderData, pages: readonly string[], query: string): Map<string, ScreenData[]> {
  const term = query.trim().toLowerCase();
  const includesTerm = (name: string) => name.toLowerCase().includes(term);
  const namedPages = pages.filter((page) => includesTerm(pageName(page)));
  const matches = new Map<string, ScreenData[]>();
  for (const page of pages) {
    const screens = ownScreens(data, page);
    if (namedPages.some((named) => isInPage(page, named))) matches.set(page, screens);
    else {
      const matchingScreens = screens.filter((screen) => includesTerm(screen.name));
      if (matchingScreens.length > 0) matches.set(page, matchingScreens);
    }
  }
  for (const page of [...matches.keys()]) {
    for (const ancestor of pages) {
      if (isNestedPage(page, ancestor) && !matches.has(ancestor)) matches.set(ancestor, []);
    }
  }
  return matches;
}

function ownScreens(data: DesignFolderData, page: string): ScreenData[] {
  return data.screens.filter((screen) => screen.page === page);
}

/** The pages that have an arrow: those with screens of their own or nested pages, in navigation order. */
export function collapsiblePages(data: DesignFolderData): string[] {
  const pages = navigationPages(data);
  return pages.filter((page) => canCollapse(data, pages, page));
}

/**
 * The header control that collapses every collapsible page while any of them
 * is expanded, and otherwise expands them all. `undefined` when no page can collapse.
 */
export function collapseAllControl(
  data: DesignFolderData,
  collapsedPages: ReadonlySet<string>,
): { collapse: boolean; label: string; icon: LucideIconName; pages: string[] } | undefined {
  const pages = collapsiblePages(data);
  if (pages.length === 0) return undefined;
  const collapse = pages.some((page) => !collapsedPages.has(page));
  return collapse
    ? { collapse, label: "Collapse all pages", icon: "chevrons-down-up", pages }
    : { collapse, label: "Expand all pages", icon: "chevrons-up-down", pages };
}

function canCollapse(data: DesignFolderData, pages: readonly string[], page: string): boolean {
  return data.screens.some((screen) => screen.page === page) || pages.some((other) => isNestedPage(other, page));
}

/** The root page has no nested pages: it includes only root-level screens. */
function isNestedPage(page: string, ancestor: string): boolean {
  return page !== ancestor && isInPage(page, ancestor);
}
