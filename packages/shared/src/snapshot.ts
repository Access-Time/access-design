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

/**
 * The snapshot with the name of each screen: everything that Studio needs to
 * list the design folder. Screen sources and resources stay in their files and
 * load by URL. Each frame reads its size and metadata diagnostics from the
 * source that it renders, so the data does not carry them.
 */
export interface DesignFolderData extends DesignFolderSnapshot {
  screens: ScreenData[];
}

export interface ScreenData extends ScreenRecord {
  /** The title of the screen, or a name made from its file name. */
  name: string;
}

/**
 * The live event stream of `access-design run`, the only path that the local
 * server adds to the design folder. While `run` is active, a design file at
 * `.design/api/events` is not served at this path.
 */
export const designEventsPath = "/api/events";

/** A state of the design folder that `access-design run` reports. */
export interface LiveRevision {
  /**
   * A random ID that the CLI process makes when it starts. A new ID means that
   * the process restarted and its revisions started again.
   */
  instanceId: string;
  /**
   * Increases by one each time the process publishes a change after its first
   * read of the design folder. The first message on a new event stream repeats
   * the current revision.
   */
  revision: number;
  /**
   * Why the process could not read the design folder. Set only while no read
   * has succeeded since the process started, so the data is empty. A later
   * read that fails keeps the last data and sets no error.
   */
  readError?: string;
}

/**
 * One message of the live event stream. Every message carries the design
 * folder data at its revision. The first message of a connection is the
 * current state, without paths.
 */
export interface DesignChange extends LiveRevision, DesignFolderData {
  /**
   * The files and folders that changed since the previous revision, relative to
   * the design folder with forward slashes. A path can name a removed item or a
   * folder. `null` means that the change is not known in detail, so everything
   * must be read again.
   */
  paths?: string[] | null;
}
