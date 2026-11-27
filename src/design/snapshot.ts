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
