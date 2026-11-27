import { readdir } from "node:fs/promises";
import path from "node:path";
import type { ScreenRecord, WorkspaceSnapshot } from "../design/snapshot.js";

const screensFolder = "screens";

/**
 * Reads a snapshot of the design folder. HTML files below `screens/` are screens.
 * This never writes to the folder. Full page discovery rules belong to a later slice.
 */
export async function readWorkspace(designDir: string): Promise<WorkspaceSnapshot> {
  const screens: ScreenRecord[] = [];
  await collectScreens(designDir, path.join(designDir, screensFolder), screens);
  screens.sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  return { screens };
}

async function collectScreens(designDir: string, dir: string, screens: ScreenRecord[]): Promise<void> {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (error) {
    // A design folder without a screens folder has no screens yet.
    if (isMissingPath(error)) return;
    throw error;
  }
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      await collectScreens(designDir, fullPath, screens);
    } else if (entry.isFile() && entry.name.toLowerCase().endsWith(".html")) {
      screens.push({ path: path.relative(designDir, fullPath).split(path.sep).join("/") });
    }
  }
}

export function isMissingPath(error: unknown): boolean {
  return error instanceof Error && "code" in error && (error.code === "ENOENT" || error.code === "ENOTDIR");
}
