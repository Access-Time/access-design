import { watch, type FSWatcher } from "node:fs";
import path from "node:path";

/** Quiet period that groups the several file events of one editor save. */
const settleMilliseconds = 50;

export interface DesignFolderWatcher {
  close(): void;
}

/**
 * The paths that changed in one burst, relative to the design folder with
 * forward slashes. A path can name a file or a folder, and the item may no
 * longer exist. `undefined` means that the platform did not say what changed.
 */
export type ChangedPaths = string[] | undefined;

/**
 * Calls `onChange` after files or folders below `designDir` change, once per
 * burst of events. This never writes to the folder.
 *
 * It relies on recursive `fs.watch` (macOS, Windows, and Linux on Node.js 20+).
 * The watcher is not persistent, so it never keeps the process alive.
 */
export function watchDesignFolder(
  designDir: string,
  onChange: (paths: ChangedPaths) => void,
  onError: (error: Error) => void,
): DesignFolderWatcher {
  let timer: NodeJS.Timeout | undefined;
  let pending: Set<string> | undefined = new Set();
  let watcher: FSWatcher;
  try {
    watcher = watch(designDir, { recursive: true, persistent: false });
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
