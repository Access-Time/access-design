import path from "node:path";
import { readDesignFolderData } from "../designFolder/readDesignFolderData.js";
import { createEntryDocument, readEntryDocumentTemplate } from "../entryDocument/entryDocument.js";
import { embedDesignFiles } from "../exportCanvas/embedDesignFiles.js";
import { exportedPages, selectScreens } from "../exportCanvas/selectScreens.js";
import { checkDesignFolder } from "./checkDesignFolder.js";

export type ExportDocument = { html: string; screenCount: number } | { problem: string };

/**
 * Makes the self-contained entry document of the selected screens. Returns a
 * design folder problem as a message; a selector that matches no screen throws.
 */
export async function createExportDocument(designDir: string, selectors: readonly string[], studioDir: string): Promise<ExportDocument> {
  const folder = path.resolve(designDir);
  const problem = await checkDesignFolder(folder);
  if (problem) return { problem };

  const data = await readDesignFolderData(folder);
  const screens = selectScreens(data.screens, selectors);
  const embeddedFiles = await embedDesignFiles(folder, screens.map((screen) => screen.path));
  const template = await readEntryDocumentTemplate(studioDir);
  const pages = exportedPages(data.pages, screens);
  return { html: createEntryDocument(template, { kind: "export", pages, screens, embeddedFiles }), screenCount: screens.length };
}

export function screenCountText(count: number): string {
  return `${count} ${count === 1 ? "screen" : "screens"}`;
}
