import type { DesignFolderData, LiveRevision } from "./snapshot.js";

/**
 * The data in an entry document. Its `kind` names the command that made the
 * document, and each kind carries only its own fields. The data gives Studio
 * the pages and screens in each case.
 */
export type EntryDocumentData = LiveEntryDocumentData | StaticEntryDocumentData | ExportEntryDocumentData;

/** The document that `access-design run` makes in memory for each request. */
export interface LiveEntryDocumentData extends DesignFolderData {
  kind: "live";
  /** Studio follows the live event stream from this revision. */
  live: LiveRevision;
  /**
   * An opaque ID of the design folder. Every process serves its folder at the
   * root of the same default origin, so Studio uses the ID to keep browser
   * storage of one folder apart from another.
   */
  designFolderId: string;
}

/**
 * The document that `access-design build` writes to the design folder. Studio
 * reads the design files beside it and never requests the event stream.
 */
export interface StaticEntryDocumentData extends DesignFolderData {
  kind: "static";
}

/**
 * The self-contained document that `access-design export` writes. It lists the
 * selected screens and every page that holds one of them, and carries their files.
 */
export interface ExportEntryDocumentData extends DesignFolderData {
  kind: "export";
  embeddedFiles: EmbeddedFiles;
}

export interface EmbeddedFiles {
  /** Screen HTML and stylesheets, by path relative to the design folder. */
  text: Record<string, string>;
  /** Other local resources, stored as data URLs by the same kind of path. */
  assets: Record<string, string>;
}

/** The ID of the `<script type="application/json">` element that holds the `EntryDocumentData`. */
export const entryDocumentDataId = "access-design-data";

/** The Studio build file that both commands turn into an entry document. */
export const entryDocumentTemplateName = "entry-document.html";

/** The file name of the entry document in the design folder. */
export const entryDocumentName = "index.html";
