export const screensFolder = "screens";

/** The empty path filters only root-level screens, shown as Uncategorized. */
export const rootPagePath = "";

export const rootPageName = "Uncategorized";

/** Compare segments by UTF-16 code unit so tree order is stable across locales and file systems. */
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

/** The root page includes only root-level screens; other pages include descendants. */
export function isInPage(screenPage: string, filterPage: string): boolean {
  if (filterPage === rootPagePath) return screenPage === rootPagePath;
  return screenPage === filterPage || screenPage.startsWith(`${filterPage}/`);
}

export function pageName(pagePath: string): string {
  if (pagePath === rootPagePath) return rootPageName;
  return readableName(pagePath.split("/").pop() ?? pagePath);
}

export function pageTitle(pagePath: string): string {
  if (pagePath === rootPagePath) return rootPageName;
  return pagePath.split("/").map(readableName).join(" / ");
}

export function readableName(name: string): string {
  const words = name.replace(/[-_]/g, " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
