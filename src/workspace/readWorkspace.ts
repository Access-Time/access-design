import { readdir } from "node:fs/promises";
import path from "node:path";
import { comparePaths, screensFolder } from "../design/pages.js";
import type { PageRecord, ScreenRecord, WorkspaceSnapshot } from "../design/snapshot.js";

/**
 * Reads a snapshot of the design folder. Every folder below `screens/` is a
 * page, and every `.html` file below it is a screen. No registration or
 * workspace file is read. This never writes to the folder.
 */
export async function readWorkspace(designDir: string): Promise<WorkspaceSnapshot> {
  const pages: PageRecord[] = [];
  const screens: ScreenRecord[] = [];
  await collect(path.join(designDir, screensFolder), [], pages, screens);
  pages.sort((a, b) => comparePaths(a.path, b.path));
  screens.sort((a, b) => comparePaths(a.path, b.path));
  return { pages, screens };
}

/** Walks one folder. `segments` is its path below `screens/`. */
async function collect(dir: string, segments: string[], pages: PageRecord[], screens: ScreenRecord[]): Promise<void> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    // A design folder without a screens folder has no screens yet.
    if (isMissingPath(error)) return;
    throw error;
  }
  const page = segments.join("/");
  for (const entry of entries) {
    if (entry.isDirectory()) {
      const childSegments = [...segments, entry.name];
      pages.push({ path: childSegments.join("/") });
      await collect(path.join(dir, entry.name), childSegments, pages, screens);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".html")) {
      screens.push({ path: [screensFolder, ...segments, entry.name].join("/"), page });
    }
  }
}

export function isMissingPath(error: unknown): boolean {
  return error instanceof Error && "code" in error && (error.code === "ENOENT" || error.code === "ENOTDIR");
}
