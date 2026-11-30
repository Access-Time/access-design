import path from "node:path";
import type { StaticCanvasData, StaticScreenRecord } from "@access-design/shared/staticCanvas";
import { errorMessage } from "../commands/commandErrors.js";
import { isMissingPath, readDesignFolder } from "../designFolder/readDesignFolder.js";
import { readScreenSource } from "../parsing/readScreenSource.js";

/**
 * Lists the pages and screens of the design folder with the metadata of each
 * screen, as the local server reports them. A screen removed during the read
 * is left out. Another read error stops the build.
 */
export async function collectStaticCanvasData(designDir: string): Promise<StaticCanvasData> {
  const { pages, screens } = await readDesignFolder(designDir);
  const records: StaticScreenRecord[] = [];
  for (const screen of screens) {
    try {
      const { metadata } = await readScreenSource(path.join(designDir, ...screen.path.split("/")));
      records.push({ ...screen, metadata });
    } catch (error) {
      if (isMissingPath(error)) continue;
      throw new Error(`Could not read ${screen.path}: ${errorMessage(error)}`, { cause: error });
    }
  }
  return { pages, screens: records };
}
