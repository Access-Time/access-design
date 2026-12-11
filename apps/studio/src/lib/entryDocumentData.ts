import { entryDocumentDataId, type EmbeddedFiles, type EntryDocumentData } from "@access-design/shared/entryDocument";
import { isDesignFolderData, isLiveRevision } from "./designFolderData";

/**
 * Reads the data that `access-design run`, `build`, or `export` put into the
 * entry document. Throws when the page has no valid data for its kind.
 */
export function readEntryDocumentData(page: Document): EntryDocumentData {
  let data: unknown;
  try {
    data = JSON.parse(page.getElementById(entryDocumentDataId)?.textContent ?? "");
  } catch {
    data = undefined;
  }
  if (!isEntryDocumentData(data)) {
    throw new Error("This canvas has no valid design folder data. Run access-design build again to write a new index.html.");
  }
  return data;
}

function isEntryDocumentData(data: unknown): data is EntryDocumentData {
  if (!isDesignFolderData(data) || !("kind" in data)) return false;
  switch (data.kind) {
    case "live":
      return !hasFieldOfOtherKind(data, "live") &&
        "live" in data && isLiveRevision(data.live) &&
        "designFolderId" in data && typeof data.designFolderId === "string";
    case "static":
      return !hasFieldOfOtherKind(data, "static");
    case "export":
      return !hasFieldOfOtherKind(data, "export") && "embeddedFiles" in data && isEmbeddedFiles(data.embeddedFiles);
    default:
      return false;
  }
}

const fieldsOfKind: Record<EntryDocumentData["kind"], readonly string[]> = {
  live: ["live", "designFolderId"],
  static: [],
  export: ["embeddedFiles"],
};

/** Each kind carries only its own fields, so a field of another kind means that the data is not valid. */
function hasFieldOfOtherKind(data: object, kind: EntryDocumentData["kind"]): boolean {
  const own = new Set(fieldsOfKind[kind]);
  return Object.values(fieldsOfKind).some((fields) => fields.some((field) => !own.has(field) && field in data));
}

function isEmbeddedFiles(value: unknown): value is EmbeddedFiles {
  return typeof value === "object" && value !== null &&
    "text" in value && isStringRecord(value.text) &&
    "assets" in value && isStringRecord(value.assets);
}

function isStringRecord(value: unknown): boolean {
  return typeof value === "object" && value !== null && !Array.isArray(value) &&
    Object.values(value).every((entry: unknown) => typeof entry === "string");
}
