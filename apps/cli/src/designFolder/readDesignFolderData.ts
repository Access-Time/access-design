import { readFile } from "node:fs/promises";
import path from "node:path";
import type { DesignFolderData, ScreenData } from "@access-design/shared/snapshot";
import { errorMessage } from "../commands/commandErrors.js";
import { readScreenMetadata } from "@access-design/shared/screenMetadata";
import { readScreenDocument } from "../validation/screenDocument.js";
import { isMissingPath, readDesignFolder } from "./readDesignFolder.js";

export interface ReadDataOptions {
  /**
   * List a screen that cannot be read with the metadata of an empty file, so
   * Studio still shows its frame and the read error there. Otherwise such a
   * screen stops the read.
   */
  listUnreadableScreens?: boolean;
}

/**
 * Lists the pages and screens of the design folder with the metadata of each
 * screen. A screen removed during the read is left out.
 */
export async function readDesignFolderData(designDir: string, options: ReadDataOptions = {}): Promise<DesignFolderData> {
  const { pages, screens } = await readDesignFolder(designDir);
  const records: ScreenData[] = [];
  for (const screen of screens) {
    let source: string;
    try {
      source = await readFile(path.join(designDir, ...screen.path.split("/")), "utf8");
    } catch (error) {
      if (isMissingPath(error)) continue;
      if (!options.listUnreadableScreens) throw new Error(`Could not read ${screen.path}: ${errorMessage(error)}`, { cause: error });
      source = "";
    }
    const fileName = screen.path.slice(screen.path.lastIndexOf("/") + 1);
    records.push({ ...screen, metadata: readScreenMetadata(readScreenDocument(source).head, fileName) });
  }
  return { pages, screens: records };
}
