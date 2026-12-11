import path from "node:path";
import { readDesignFolderData } from "../designFolder/readDesignFolderData.js";
import { createEntryDocument, readEntryDocumentTemplate } from "../entryDocument/entryDocument.js";
import { embedDesignFiles } from "../exportCanvas/embedDesignFiles.js";
import { exportedPages, selectScreens } from "../exportCanvas/selectScreens.js";
import { checkDesignFolder } from "./checkDesignFolder.js";
import { reportCommandError } from "./commandErrors.js";
import type { ExportArguments } from "./createProgram.js";

export async function exportCommand(options: ExportArguments & { studioDir: string }): Promise<number> {
  const designDir = path.resolve(options.designDir);
  const output = path.resolve(options.output);
  const problem = await checkDesignFolder(designDir);
  if (problem) return reportCommandError(problem);
  if (path.extname(output).toLowerCase() !== ".html") return reportCommandError("Give an output path ending in .html.");

  const data = await readDesignFolderData(designDir);
  const screens = selectScreens(data.screens, options.selectors);
  const embeddedFiles = await embedDesignFiles(designDir, screens.map((screen) => screen.path));
  const template = await readEntryDocumentTemplate(options.studioDir);
  const { writeExportDocument } = await import("../entryDocument/writeEntryDocument.js");
  const pages = exportedPages(data.pages, screens);
  await writeExportDocument(output, createEntryDocument(template, { kind: "export", pages, screens, embeddedFiles }));
  console.log(`Exported ${screens.length} ${screens.length === 1 ? "screen" : "screens"} to ${output}.`);
  return 0;
}
