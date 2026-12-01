import { isInPage, pageName, screensFolder } from "@access-design/shared/pages";
import type { DesignFolderData } from "@access-design/shared/snapshot";
import { navigationPages } from "../../lib/navigationPages";

export type PageEntry = ReturnType<typeof pageRows>[number];

/**
 * A collapsed page hides only the screens directly in it. Its row, its count,
 * and its nested pages stay listed.
 */
export function pageRows(data: DesignFolderData, collapsedPages: ReadonlySet<string>) {
  return navigationPages(data).map((page) => {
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
         * The arrow for the page's own screen list, or `undefined` when the page has no screens of its own.
         * `left` centres the 24px `.screen-list-toggle` on the 14px `.tree-slot` that starts the row (see styles.css).
         */
        screenList: ownScreens.length > 0 ? { expanded, label: `Screens in ${label}`, left: paddingLeft - 5 } : undefined,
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
