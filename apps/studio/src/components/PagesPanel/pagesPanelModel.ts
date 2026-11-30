import { isInPage, pageName, screensFolder, readableName } from "@access-design/shared/pages";
import type { DesignFolderSnapshot } from "@access-design/shared/snapshot";
import { navigationPages } from "../../lib/navigationPages";

export function provisionalScreenName(path: string): string {
  return readableName((path.split("/").pop() ?? path).replace(/\.html$/i, ""));
}

export type PageEntry = ReturnType<typeof pageRows>[number];

export function pageRows(snapshot: DesignFolderSnapshot, names: ReadonlyMap<string, string>) {
  return navigationPages(snapshot).map((page) => {
    const depth = page.split("/").length - 1;
    const label = pageName(page);
    const count = snapshot.screens.filter((screen) => isInPage(screen.page, page)).length;
    return {
      row: {
        label,
        page,
        count,
        ariaLabel: `${label}, ${count} ${count === 1 ? "screen" : "screens"}`,
        title: [screensFolder, page].filter(Boolean).join("/"),
        paddingLeft: 8 + depth * 12,
      },
      screens: snapshot.screens
        .filter((screen) => screen.page === page)
        .map((screen) => ({
          screen,
          name: names.get(screen.path) ?? provisionalScreenName(screen.path),
          paddingLeft: 29 + depth * 12,
        })),
    };
  });
}
