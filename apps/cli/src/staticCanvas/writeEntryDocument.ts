import { randomBytes } from "node:crypto";
import { lstat, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { isMissingPath } from "../designFolder/readDesignFolder.js";
import { entryDocumentName } from "@access-design/shared/staticCanvas";
import { isGeneratedEntryDocument } from "./entryDocument.js";

export class EntryDocumentConflictError extends Error {
  constructor(readonly target: string) {
    super(
      `${target} was not written by access-design build, so the build did not replace it. ` +
      `Move or rename that file, then build again.`,
    );
    this.name = "EntryDocumentConflictError";
  }
}

/**
 * Writes the entry document into the design folder and returns its path.
 * Only a regular file that an earlier build wrote may be replaced. The new
 * document is written beside it first and then renamed over it, so a failed
 * write never leaves a partial document.
 */
export async function writeEntryDocument(designDir: string, html: string): Promise<string> {
  const target = path.join(designDir, entryDocumentName);
  await checkReplaceable(target);
  const temporary = path.join(designDir, `.${entryDocumentName}.${randomBytes(6).toString("hex")}.tmp`);
  try {
    await writeFile(temporary, html, { flag: "wx" });
    await rename(temporary, target);
  } catch (error) {
    await rm(temporary, { force: true });
    throw error;
  }
  return target;
}

async function checkReplaceable(target: string): Promise<void> {
  let info;
  try {
    info = await lstat(target);
  } catch (error) {
    if (isMissingPath(error)) return;
    throw error;
  }
  if (!info.isFile() || !isGeneratedEntryDocument(await readFile(target, "utf8"))) {
    throw new EntryDocumentConflictError(target);
  }
}
