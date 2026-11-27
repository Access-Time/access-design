/**
 * The read-only snapshot that the local process sends to the viewer.
 * It has no Node.js or DOM dependencies so both sides share one definition.
 */
export interface WorkspaceSnapshot {
  screens: ScreenRecord[];
}

export interface ScreenRecord {
  /** Normalized path relative to the design folder, with forward slashes. Example: `screens/home.html`. */
  path: string;
}

/** URL path prefix under which the local process serves design-folder files. */
export const designResourcePrefix = "/design/";

/** URL path of the workspace snapshot. The name does not imply a workspace file. */
export const workspaceSnapshotPath = "/api/workspace";

/**
 * URL path of the change stream (server-sent events). Each `message` event has
 * a JSON `DesignChange` body. The revision increases after files in the design
 * folder change.
 */
export const designEventsPath = "/api/events";

export interface DesignChange {
  revision: number;
}
