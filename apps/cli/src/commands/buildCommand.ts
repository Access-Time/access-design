import { readFile } from "node:fs/promises";
import path from "node:path";
import { staticCanvasTemplateName } from "@access-design/shared/staticCanvas";
import { collectStaticCanvasData } from "../staticCanvas/collectStaticCanvasData.js";
import { createEntryDocument } from "../staticCanvas/entryDocument.js";
import { checkDesignFolder } from "./checkDesignFolder.js";
import { reportCommandError } from "./commandErrors.js";

export interface BuildOptions {
  designDir: string;
  studioDir: string;
}

/** Writes the static entry document into the design folder and exits. Returns the exit code. */
export async function buildCommand(options: BuildOptions): Promise<number> {
  const designDir = path.resolve(options.designDir);
  const folderProblem = await checkDesignFolder(designDir);
  if (folderProblem) return reportCommandError(folderProblem);

  // The writer is the only CLI module that changes files. The dynamic import
  // keeps it in its own bundle chunk, so the package test can check that the
  // rest of the CLI only reads.
  const { EntryDocumentConflictError, writeEntryDocument } = await import("../staticCanvas/writeEntryDocument.js");
  const template = await readFile(path.join(options.studioDir, staticCanvasTemplateName), "utf8");
  const data = await collectStaticCanvasData(designDir);
  let target;
  try {
    target = await writeEntryDocument(designDir, createEntryDocument(template, data));
  } catch (error) {
    if (error instanceof EntryDocumentConflictError) return reportCommandError(error.message);
    throw error;
  }

  const screens = data.screens.length === 1 ? "1 screen" : `${data.screens.length} screens`;
  console.log(`Built ${target} with ${screens}.`);
  console.log(`Serve the whole folder ${designDir} over HTTP to view the canvas. Build again after the designs change.`);
  return 0;
}
