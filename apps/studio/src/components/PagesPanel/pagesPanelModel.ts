import { isInPage, pageName, screensFolder } from "@access-design/shared/pages";
import type { DesignFolderData } from "@access-design/shared/snapshot";
import { navigationPages } from "../../lib/navigationPages";
import type { LucideIconName } from "../LucideIcon";

export type PageEntry = ReturnType<typeof pageRows>[number];

/**
 * A collapsed page hides its screens and its nested pages, with their screens.
 * Its row and its count stay listed. A nested page keeps its own choice while
 * an ancestor hides it.
 */
export function pageRows(data: DesignFolderData, collapsedPages: ReadonlySet<string>) {
  const pages = navigationPages(data);
  const isHidden = (page: string) => [...collapsedPages].some((collapsed) => isNestedPage(page, collapsed));
  return pages.filter((page) => !isHidden(page)).map((page) => {
    const depth = page.split("/").length - 1;
    const label = pageName(page);
    const count = data.screens.filter((screen) => isInPage(screen.page, page)).length;
    const ownScreens = data.screens.filter((screen) => screen.page === page);
    const expanded = !collapsedPages.has(page);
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
        screenList: canCollapse(data, pages, page) ? { expanded, label: `Screens in ${label}`, left: paddingLeft - 5 } : undefined,
      },
      screens: expanded
        ? ownScreens.map((screen) => ({
            screen,
            name: screen.name,
            paddingLeft: 29 + depth * 12,
          }))
        : [],
    };
  });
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
