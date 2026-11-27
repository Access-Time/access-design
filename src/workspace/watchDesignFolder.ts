import { watch, type FSWatcher } from "node:fs";

/** Quiet period that groups the several file events of one editor save. */
const settleMilliseconds = 50;

export interface DesignFolderWatcher {
  close(): void;
}

/**
 * Calls `onChange` after files below `designDir` change, once per burst of
 * events. This never writes to the folder.
 *
 * This is the minimal change signal for live metadata and size updates. It
 * relies on recursive `fs.watch` (macOS, Windows, and Linux on Node.js 20+).
 * Live discovery of added or removed screens belongs to a later slice.
 */
export function watchDesignFolder(
  designDir: string,
  onChange: () => void,
  onError: (error: Error) => void,
): DesignFolderWatcher {
  let timer: NodeJS.Timeout | undefined;
  let watcher: FSWatcher;
  try {
    watcher = watch(designDir, { recursive: true, persistent: false });
  } catch (error) {
    onError(error instanceof Error ? error : new Error(String(error)));
    return { close: () => undefined };
  }
  watcher.on("change", () => {
    clearTimeout(timer);
    timer = setTimeout(onChange, settleMilliseconds);
  });
  watcher.on("error", onError);
  return {
    close() {
      clearTimeout(timer);
      watcher.close();
    },
  };
}
