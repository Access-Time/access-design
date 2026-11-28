import { isInPage, pageName, rootPagePath, screensFolder, readableName } from "@access-design/shared/pages";
import type { DesignFolderSnapshot } from "@access-design/shared/snapshot";

export function provisionalScreenName(path: string): string {
  return readableName((path.split("/").pop() ?? path).replace(/\.html$/i, ""));
}

export function pageRows(snapshot: DesignFolderSnapshot, names: ReadonlyMap<string, string>) {
  const entries = snapshot.pages.map((page) => ({ path: page.path, depth: page.path.split("/").length - 1 }));
  if (snapshot.screens.some((screen) => screen.page === rootPagePath)) entries.push({ path: rootPagePath, depth: 0 });

  const row = (label: string, page: string | null, depth: number) => {
    const count = snapshot.screens.filter((screen) => page === null || isInPage(screen.page, page)).length;
    const icon: "layout-grid" | "folder" = page === null ? "layout-grid" : "folder";
    return {
      label,
      page,
      count,
      ariaLabel: `${label}, ${count} ${count === 1 ? "screen" : "screens"}`,
      title: page === null ? undefined : [screensFolder, page].filter(Boolean).join("/"),
      paddingLeft: 8 + depth * 12,
      icon,
    };
  };

  return {
    allPages: row("All pages", null, 0),
    entries: entries.map((entry) => ({
      row: row(pageName(entry.path), entry.path, entry.depth),
      screens: snapshot.screens
        .filter((screen) => screen.page === entry.path)
        .map((screen) => ({
          screen,
          name: names.get(screen.path) ?? provisionalScreenName(screen.path),
          paddingLeft: 29 + entry.depth * 12,
        })),
    })),
  };
}
