import { watch } from "node:fs";
import path from "node:path";
import { FolderTreeWatcher } from "./folderTreeWatcher.js";

/** Quiet period that groups the several file events of one editor save. */
const settleMilliseconds = 50;

export interface DesignFolderWatcher {
  close(): void;
}

/** The part of `FSWatcher` that `FolderTreeWatcher` also provides. */
interface FolderEvents {
  on(event: "change", listener: (eventType: string, fileName: string | null) => void): unknown;
  on(event: "error", listener: (error: Error) => void): unknown;
  close(): void;
}

/**
 * The paths that changed in one burst, relative to the design folder with
 * forward slashes. A path can name a file or a folder, and the item may no
 * longer exist. `undefined` means that the platform did not say what changed.
 */
export type ChangedPaths = string[] | undefined;

/** The watcher is not persistent, so it cannot keep the CLI process alive. */
export function watchDesignFolder(
  designDir: string,
  onChange: (paths: ChangedPaths) => void,
  onError: (error: Error) => void,
): DesignFolderWatcher {
  let timer: NodeJS.Timeout | undefined;
  let pending: Set<string> | undefined = new Set();
  let watcher: FolderEvents;
  try {
    // See FolderTreeWatcher for why Linux does not use the recursive option.
    watcher = process.platform === "linux"
      ? new FolderTreeWatcher(designDir)
      : watch(designDir, { recursive: true, persistent: false });
  } catch (error) {
    onError(error instanceof Error ? error : new Error(String(error)));
    return { close: () => undefined };
  }
  watcher.on("change", (_event, fileName) => {
    if (fileName === null || fileName === "") pending = undefined;
    else pending?.add(String(fileName).split(path.sep).join("/"));
    clearTimeout(timer);
    timer = setTimeout(() => {
      const paths = pending && [...pending].sort();
      pending = new Set();
      onChange(paths);
    }, settleMilliseconds);
  });
  watcher.on("error", onError);
  return {
    close() {
      clearTimeout(timer);
      watcher.close();
    },
  };
}
