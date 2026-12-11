import type { EntryDocumentData } from "@access-design/shared/entryDocument";
import { fixedChangeFeed, liveChangeFeed, type DesignChangeFeed } from "../../lib/designChangeFeed";
import { readEntryDocumentData } from "../../lib/entryDocumentData";
import { embeddedDesignFiles, servedDesignFiles, type DesignFiles } from "../../rendering";
import { screenListsKey } from "../PagesPanel";

/**
 * Where Studio gets the design folder: the data of the entry document and its
 * changes, the files of the screens, and what Studio can do with them. Studio
 * reads it once, and only this module tells one kind of entry document from another.
 */
export interface DesignSource {
  changes: DesignChangeFeed;
  files: DesignFiles;
  capabilities: DesignSourceCapabilities;
  /** Starts to follow the changes. Returns the function that stops. */
  follow(): () => void;
  /** Why the entry document has no valid data. The source is then empty. */
  loadError?: string;
}

export interface DesignSourceCapabilities {
  /** The URL hash names the shown page and screen, and browser history moves between them. */
  locationSync: boolean;
  /** Where the Pages panel stores collapsed screen lists. Without a key, choices last only for this visit. */
  screenListsKey?: string;
  /** Studio starts with every screen shown, and the Pages panel can show them all again. */
  showAllScreens: boolean;
  /**
   * Studio fits a frame in another page, such as an HTML block in a document
   * tool. The canvas sits beside the Pages panel instead of under it.
   */
  embeddedLayout: boolean;
}

/**
 * Reads the design source from the entry document at `page`. A document
 * without valid data gives an empty source with its error, which otherwise
 * acts as a built document.
 */
export function readDesignSource(page: Document): DesignSource {
  try {
    return designSourceOf(readEntryDocumentData(page), page.location.pathname);
  } catch (error) {
    const loadError = error instanceof Error ? error.message : String(error);
    return { ...designSourceOf({ kind: "static", pages: [], screens: [] }, page.location.pathname), loadError };
  }
}

/** `pathname` is the path of the entry document, which names a built design folder in browser storage. */
export function designSourceOf(data: EntryDocumentData, pathname: string): DesignSource {
  const studio = { locationSync: true, showAllScreens: false, embeddedLayout: false };
  switch (data.kind) {
    case "live": {
      const live = liveChangeFeed(data, data.live);
      return {
        changes: live.feed,
        files: servedDesignFiles(live.feed.versionOf),
        capabilities: { ...studio, screenListsKey: screenListsKey(data.designFolderId, pathname) },
        follow: live.connect,
      };
    }
    case "static": {
      const changes = fixedChangeFeed(data);
      return {
        changes,
        files: servedDesignFiles(changes.versionOf),
        capabilities: { ...studio, screenListsKey: screenListsKey(undefined, pathname) },
        follow: () => () => {},
      };
    }
    case "export":
      return {
        changes: fixedChangeFeed(data),
        files: embeddedDesignFiles(data.embeddedFiles),
        capabilities: { locationSync: false, showAllScreens: true, embeddedLayout: true },
        follow: () => () => {},
      };
  }
}
