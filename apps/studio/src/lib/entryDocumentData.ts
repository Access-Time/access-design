import { entryDocumentDataId, type EntryDocumentData } from "@access-design/shared/entryDocument";
import { isDesignFolderData, isLiveRevision } from "./designFolderData";

/**
 * Reads the data that `access-design run` or `access-design build` put into
 * the entry document. Throws when the page has no valid data.
 */
export function readEntryDocumentData(page: Document): EntryDocumentData {
  let data: unknown;
  try {
    data = JSON.parse(page.getElementById(entryDocumentDataId)?.textContent ?? "");
  } catch {
    data = undefined;
  }
  if (
    !isDesignFolderData(data) ||
    ("live" in data && !isLiveRevision(data.live)) ||
    ("designFolderId" in data && typeof data.designFolderId !== "string") ||
    ("embeddedFiles" in data && ("live" in data || !isEmbeddedFiles(data.embeddedFiles)))
  ) {
    throw new Error("This canvas has no valid design folder data. Run access-design build again to write a new index.html.");
  }
  return data;
}

function isEmbeddedFiles(value: unknown): boolean {
  return typeof value === "object" && value !== null &&
    "text" in value && isStringRecord(value.text) &&
    "assets" in value && isStringRecord(value.assets);
}

function isStringRecord(value: unknown): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    Object.values(value).every((entry: unknown) => typeof entry === "string");
}
