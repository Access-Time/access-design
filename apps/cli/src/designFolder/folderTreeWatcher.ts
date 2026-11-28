import { EventEmitter } from "node:events";
import { lstatSync, readdirSync, watch, type FSWatcher } from "node:fs";
import path from "node:path";

/** Folders that disappear or become unreadable while Studio runs. */
const skippedErrorCodes = new Set(["EACCES", "EPERM", "ENOENT", "ENOTDIR"]);

function isSkippedError(error: unknown): boolean {
  return error instanceof Error && "code" in error && skippedErrorCodes.has(String(error.code));
}

function toError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

/**
 * Watches a folder and all of its subfolders with one non-recursive watcher
 * per folder. It emits `change` with the changed path relative to the root,
 * or `null` when the platform did not say what changed, and `error` for
 * failures that stop part of the tree from being watched.
 *
 * Node.js implements `fs.watch` with `recursive: true` on Linux in
 * JavaScript. In Node.js 24 it throws an uncaught `EACCES` when a watched
 * folder becomes unreadable, which ends the process. This watcher skips
 * folders that it cannot read and watches them again when they change.
 *
 * Like the design folder reader, it does not follow symbolic links.
 */
export class FolderTreeWatcher extends EventEmitter {
  readonly #root: string;
  readonly #watchers = new Map<string, FSWatcher>();
  #closed = false;

  /** Throws when the root folder cannot be watched. */
  constructor(root: string) {
    super();
    this.#root = root;
    this.#watchers.set("", this.#watchFolder(""));
    this.#watchSubfolders("");
  }

  close(): void {
    this.#closed = true;
    for (const watcher of this.#watchers.values()) watcher.close();
    this.#watchers.clear();
  }

  #watchFolder(relativeDir: string): FSWatcher {
    const watcher = watch(path.join(this.#root, relativeDir), { persistent: false });
    watcher.on("change", (eventType, fileName) => {
      if (this.#closed) return;
      if (fileName === null || fileName === "") {
        this.emit("change", eventType, null);
        return;
      }
      const name = String(fileName);
      // Linux names an event about the watched folder itself with the
      // folder's own name. A child can have the same name, so report both.
      if (relativeDir !== "" && name === path.basename(relativeDir)) {
        this.#refresh(relativeDir);
        this.emit("change", eventType, relativeDir);
      }
      const relativePath = path.join(relativeDir, name);
      this.#refresh(relativePath);
      this.emit("change", eventType, relativePath);
    });
    watcher.on("error", (error) => {
      if (relativeDir !== "" && isSkippedError(error)) this.#unwatchTree(relativeDir);
      else this.#reportError(error);
    });
    return watcher;
  }

  /** Adds watchers for the folder and its subfolders that are not watched yet. */
  #watchTree(relativeDir: string): void {
    if (!this.#watchers.has(relativeDir)) {
      try {
        this.#watchers.set(relativeDir, this.#watchFolder(relativeDir));
      } catch (error) {
        if (!isSkippedError(error)) this.#reportError(error);
        return;
      }
    }
    this.#watchSubfolders(relativeDir);
  }

  #watchSubfolders(relativeDir: string): void {
    let entries;
    try {
      entries = readdirSync(path.join(this.#root, relativeDir), { withFileTypes: true });
    } catch (error) {
      if (!isSkippedError(error)) this.#reportError(error);
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) this.#watchTree(path.join(relativeDir, entry.name));
    }
  }

  #unwatchTree(relativeDir: string): void {
    const prefix = relativeDir + path.sep;
    for (const [dir, watcher] of this.#watchers) {
      if (dir !== relativeDir && !dir.startsWith(prefix)) continue;
      watcher.close();
      this.#watchers.delete(dir);
    }
  }

  /** Matches the watchers to what now exists at the changed path. */
  #refresh(relativePath: string): void {
    let isDirectory;
    try {
      isDirectory = lstatSync(path.join(this.#root, relativePath)).isDirectory();
    } catch (error) {
      if (isSkippedError(error)) this.#unwatchTree(relativePath);
      else this.#reportError(error);
      return;
    }
    if (isDirectory) this.#watchTree(relativePath);
    else this.#unwatchTree(relativePath);
  }

  /** Reports later, so that errors found during construction reach listeners. */
  #reportError(error: unknown): void {
    process.nextTick(() => {
      if (!this.#closed) this.emit("error", toError(error));
    });
  }
}
