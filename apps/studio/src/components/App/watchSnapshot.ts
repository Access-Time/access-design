import { screensFolder } from "@access-design/shared/pages";
import type { DesignFolderSnapshot } from "@access-design/shared/snapshot";
import type { DesignChangeFeed } from "../../lib/designChangeFeed";
import { followRead } from "../../lib/followRead";
import type { StudioAction } from "./studioState";

/** Time between reads of a folder that could not be read. */
const snapshotRetryDelay = 1000;

/**
 * Reads the snapshot now and after each change below `screens/`. A failed read
 * is read again after `snapshotRetryDelay`, because restoring access to a folder
 * (for example with chmod) does not always produce a file event.
 */
export function watchSnapshot(
  feed: DesignChangeFeed,
  dispatch: (action: StudioAction) => void,
  loadSnapshot: () => Promise<DesignFolderSnapshot>,
): () => void {
  return followRead(feed, {
    watch: [screensFolder],
    load: loadSnapshot,
    loaded: (snapshot) => dispatch({ type: "snapshotLoaded", snapshot }),
    failed: (error) => dispatch({ type: "snapshotFailed", message: error instanceof Error ? error.message : String(error) }),
    retryAfter: snapshotRetryDelay,
  }).stop;
}
