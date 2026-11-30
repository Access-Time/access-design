import { rootPagePath } from "@access-design/shared/pages";
import type { DesignFolderSnapshot } from "@access-design/shared/snapshot";

/**
 * The page paths that the Pages panel lists, in its order. Page folders come
 * in snapshot order, then the root page, which exists only while it has screens.
 */
export function navigationPages(snapshot: DesignFolderSnapshot): string[] {
  const pages = snapshot.pages.map((page) => page.path);
  if (snapshot.screens.some((screen) => screen.page === rootPagePath)) pages.push(rootPagePath);
  return pages;
}
