import type { DesignFolderData, LiveRevision } from "./snapshot.js";

/**
 * The data in an entry document. `access-design build` writes the document to
 * the design folder. `access-design run` makes the same document in memory for
 * each request. `access-design export` includes the selected screens and their
 * resources. The data gives Studio the screen names and paths in each case.
 */
export interface EntryDocumentData extends DesignFolderData {
  /**
   * Only in a document that `access-design run` serves. Studio follows the
   * live event stream from this revision. A built document has none, so Studio
   * never requests the event stream.
   */
  live?: LiveRevision;
  /**
   * Only in a document that `access-design run` serves: an opaque ID of the
   * design folder. Every process serves its folder at the root of the same
   * default origin, so Studio uses the ID to keep browser storage of one
   * folder apart from another. A built document has none.
   */
  designFolderId?: string;
  /** Present only in a self-contained export. */
  embeddedFiles?: EmbeddedFiles;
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
