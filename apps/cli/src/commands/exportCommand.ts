import path from "node:path";
import { checkDesignFolder } from "./checkDesignFolder.js";
import { reportCommandError } from "./commandErrors.js";
import { createExportDocument, screenCountText } from "./createExportDocument.js";
import type { ExportArguments } from "./createProgram.js";

export async function exportCommand(options: ExportArguments & { studioDir: string }): Promise<number> {
  const output = path.resolve(options.output);
  // Report a design folder problem before an output path problem, so export keeps its error order.
  const folderProblem = await checkDesignFolder(path.resolve(options.designDir));
  if (folderProblem) return reportCommandError(folderProblem);
  if (path.extname(output).toLowerCase() !== ".html") return reportCommandError("Give an output path ending in .html.");

  const document = await createExportDocument(options.designDir, options.selectors, options.studioDir);
  if ("problem" in document) return reportCommandError(document.problem);
  const { writeExportDocument } = await import("../entryDocument/writeEntryDocument.js");
  await writeExportDocument(output, document.html);
  console.log(`Exported ${screenCountText(document.screenCount)} to ${output}.`);
  return 0;
}
