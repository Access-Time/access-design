/** Lists use path tree order; empty page folders remain listed. */
export interface DesignFolderSnapshot {
  pages: PageRecord[];
  screens: ScreenRecord[];
}

export interface PageRecord {
  /** Normalized folder path relative to `screens/`, with forward slashes. Example: `booking/mobile`. */
  path: string;
}

export interface ScreenRecord {
  /** Normalized path relative to the design folder, with forward slashes. Example: `screens/home.html`. */
  path: string;
  /** An empty page path means Uncategorized. */
  page: string;
}

export const designResourcePrefix = "/design/";

export const designFolderSnapshotPath = "/api/design-folder";

/** Requested with a `path` query parameter. */
export const screenSourcePath = "/api/screen";

/**
 * The first SSE message carries the instance ID and the current revision without
 * paths. Reconnecting clients use it to detect missed changes and restarts.
 */
export const designEventsPath = "/api/events";

export interface DesignChange {
  /**
   * A random ID that the CLI process makes when it starts. Every message carries
   * it. A new ID means that the process restarted and its revisions started again.
   */
  instanceId: string;
  /** Increases by one after each burst of changes in the design folder. */
  revision: number;
  /**
   * The files and folders that changed since the previous revision, relative to
   * the design folder with forward slashes. A path can name a removed item or a
   * folder. `null` means that the change is not known in detail, so everything
   * must be read again. Absent in the first message of a connection.
   */
  paths?: string[] | null;
}
