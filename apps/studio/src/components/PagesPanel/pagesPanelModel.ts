import { isInPage, pageName, screensFolder } from "@access-design/shared/pages";
import type { DesignFolderData } from "@access-design/shared/snapshot";
import { navigationPages } from "../../lib/navigationPages";

export type PageEntry = ReturnType<typeof pageRows>[number];

export function pageRows(data: DesignFolderData) {
  return navigationPages(data).map((page) => {
    const depth = page.split("/").length - 1;
    const label = pageName(page);
    const count = data.screens.filter((screen) => isInPage(screen.page, page)).length;
    return {
      row: {
        label,
        page,
        count,
        ariaLabel: `${label}, ${count} ${count === 1 ? "screen" : "screens"}`,
        title: [screensFolder, page].filter(Boolean).join("/"),
        paddingLeft: 8 + depth * 12,
      },
      screens: data.screens
        .filter((screen) => screen.page === page)
        .map((screen) => ({
          screen,
          name: screen.name,
          paddingLeft: 29 + depth * 12,
        })),
    };
  });
}
