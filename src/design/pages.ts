/**
 * Page rules shared by the local process and the viewer. Pages are folders
 * below `screens/`. This module has no DOM or Node.js dependencies.
 */

/** The folder below the design folder that holds screens and pages. */
export const screensFolder = "screens";

/**
 * The page path of screens directly inside `screens/`. These root-level
 * screens show as "Uncategorized". Filtering on this page shows only them,
 * not the screens of other pages.
 */
export const rootPagePath = "";

export const rootPageName = "Uncategorized";

/**
 * Orders normalized paths in tree order: segment by segment, by UTF-16 code
 * unit. A folder therefore comes directly before its contents
 * (`booking`, `booking/mobile`, `booking-flow`), and the order does not depend
 * on locale or on the file system.
 */
export function comparePaths(a: string, b: string): number {
  const left = a.split("/");
  const right = b.split("/");
  const shared = Math.min(left.length, right.length);
  for (let index = 0; index < shared; index += 1) {
    const x = left[index] ?? "";
    const y = right[index] ?? "";
    if (x !== y) return x < y ? -1 : 1;
  }
  return left.length - right.length;
}

/** The page path of a screen: `screens/booking/choose.html` belongs to `booking`. */
export function pageOfScreen(screenPath: string): string {
  return screenPath.split("/").slice(1, -1).join("/");
}

/**
 * True when a screen on `screenPage` shows while `filterPage` is chosen. A page
 * includes its descendants. The root page includes only root-level screens.
 */
export function isInPage(screenPage: string, filterPage: string): boolean {
  if (filterPage === rootPagePath) return screenPage === rootPagePath;
  return screenPage === filterPage || screenPage.startsWith(`${filterPage}/`);
}

/** The short page name, from its own folder: `booking/mobile-v2` becomes `Mobile v2`. */
export function pageName(pagePath: string): string {
  if (pagePath === rootPagePath) return rootPageName;
  return readableName(pagePath.split("/").pop() ?? pagePath);
}

/** The full page name, with its parent pages: `booking/mobile` becomes `Booking / Mobile`. */
export function pageTitle(pagePath: string): string {
  if (pagePath === rootPagePath) return rootPageName;
  return pagePath.split("/").map(readableName).join(" / ");
}

/**
 * Turns a file or folder name into a readable name, as the approved prototype
 * does: `-` and `_` become spaces, and the first letter becomes upper case.
 */
export function readableName(name: string): string {
  const words = name.replace(/[-_]/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
