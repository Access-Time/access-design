import { readdir, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { comparePaths, screensFolder } from "@access-design/shared/pages";
import type { DesignFolderSnapshot, PageRecord, ScreenRecord } from "@access-design/shared/snapshot";
import { isInsideFolder } from "./isInsideFolder.js";

export type ScreensFolderLocation =
  | { status: "found"; /** `<designDir>/screens`, not a link target, so read errors name the screens path. */ dir: string }
  | { status: "missing" | "not-a-folder" | "outside-design-folder" | "design-folder" };

/**
 * Finds the screens folder. A `screens` link counts only when its target is
 * inside the design folder, because Studio cannot serve files outside it. A
 * link to the design folder itself does not count, because then every file in
 * the design folder, such as the entry document, would be a screen.
 */
export async function locateScreensFolder(designDir: string): Promise<ScreensFolderLocation> {
  const screensDir = path.join(designDir, screensFolder);
  let realDesignDir;
  let realScreensDir;
  let isDirectory;
  try {
    realDesignDir = await realpath(designDir);
    realScreensDir = await realpath(screensDir);
    isDirectory = (await stat(realScreensDir)).isDirectory();
  } catch (error) {
    if (isMissingPath(error)) return { status: "missing" };
    throw error;
  }
  if (!isInsideFolder(realDesignDir, realScreensDir)) return { status: "outside-design-folder" };
  if (realScreensDir === realDesignDir) return { status: "design-folder" };
  return isDirectory ? { status: "found", dir: screensDir } : { status: "not-a-folder" };
}

/** Lists no screens when the screens folder is missing, is not a folder, or links outside the design folder or to the design folder itself. */
export async function readDesignFolder(designDir: string): Promise<DesignFolderSnapshot> {
  const pages: PageRecord[] = [];
  const screens: ScreenRecord[] = [];
  const location = await locateScreensFolder(designDir);
  if (location.status === "found") await collectPagesAndScreens(location.dir, [], pages, screens);
  pages.sort((a, b) => comparePaths(a.path, b.path));
  screens.sort((a, b) => comparePaths(a.path, b.path));
  return { pages, screens };
}

/** Links below the screens folder are skipped, so the walk cannot leave it. */
async function collectPagesAndScreens(dir: string, pageSegments: string[], pages: PageRecord[], screens: ScreenRecord[]): Promise<void> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    // A folder removed during the walk has no screens.
    if (isMissingPath(error)) return;
    throw error;
  }
  const page = pageSegments.join("/");
  for (const entry of entries) {
    if (entry.isDirectory()) {
      const childSegments = [...pageSegments, entry.name];
      pages.push({ path: childSegments.join("/") });
      await collectPagesAndScreens(path.join(dir, entry.name), childSegments, pages, screens);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".html")) {
      screens.push({ path: [screensFolder, ...pageSegments, entry.name].join("/"), page });
    }
  }
}

export function isMissingPath(error: unknown): boolean {
  return error instanceof Error && "code" in error && (error.code === "ENOENT" || error.code === "ENOTDIR");
}
