import type { DesignChangeFeed } from "./designChangeFeed";
import { changeAffects, type DesignChangeSet } from "./designChanges";

export interface FollowedReadOptions<T> {
  /** The paths to watch until a read reports its own. */
  watch: Iterable<string>;
  load(): Promise<T>;
  /** Takes the value of a read. Returns the paths to watch next, or nothing to keep `watched`. */
  loaded(value: T, watched: ReadonlySet<string>): Iterable<string> | void;
  /** Takes the error of a read. Returns the paths to watch next, or nothing to keep `watched`. */
  failed(error: unknown, watched: ReadonlySet<string>): Iterable<string> | void;
  /** Milliseconds after a failed read until the next read, if no change comes first. Omit to wait for a change or `retry()`. */
  retryAfter?: number;
}

export interface FollowedRead {
  /** Reads again now if the last read failed. Otherwise does nothing. */
  retry(): void;
  /** Stops following. The result of a read in progress is ignored. */
  stop(): void;
}

/**
 * Reads now, then reads again after each change that affects a watched path.
 *
 * - Latest wins: one read runs at a time. Changes during a read are merged.
 *   When the read ends, they are checked against the paths that it reports, and
 *   one more read starts if they affect them. So the last result always comes
 *   from a read that started after the last relevant change.
 * - `"all"` means that the changes are unknown. It affects every path, so it
 *   starts a read now, or one more read after the read in progress.
 * - After a failure, the next read starts on a change, on `retry()`, or when the
 *   `retryAfter` time ends, whichever comes first.
 * - After `stop()`, no callback runs. To restart, for example after a React
 *   StrictMode cleanup, follow again. A new followed read reads at once.
 */
export function followRead<T>(feed: DesignChangeFeed, options: FollowedReadOptions<T>): FollowedRead {
  let active = true;
  let state: "reading" | "read" | "failed" = "reading";
  let watched: ReadonlySet<string> = new Set(options.watch);
  let missed: DesignChangeSet = [];
  let retryTimer: ReturnType<typeof setTimeout> | undefined;

  const finish = (result: "read" | "failed", next: Iterable<string> | void): void => {
    if (!active) return;
    state = result;
    if (next) watched = new Set(next);
    if (changeAffects(missed, watched)) read();
    else if (result === "failed" && options.retryAfter !== undefined) retryTimer = setTimeout(read, options.retryAfter);
  };
  const read = (): void => {
    clearTimeout(retryTimer);
    state = "reading";
    missed = [];
    options.load().then(
      (value) => {
        if (active) finish("read", options.loaded(value, watched));
      },
      (error: unknown) => {
        if (active) finish("failed", options.failed(error, watched));
      },
    );
  };

  const unsubscribe = feed.subscribe((changes) => {
    if (state === "reading") missed = merge(missed, changes);
    else if (changeAffects(changes, watched)) read();
  });
  read();
  return {
    retry() {
      if (active && state === "failed") read();
    },
    stop() {
      active = false;
      clearTimeout(retryTimer);
      unsubscribe();
    },
  };
}

function merge(a: DesignChangeSet, b: DesignChangeSet): DesignChangeSet {
  return a === "all" || b === "all" ? "all" : [...a, ...b];
}
