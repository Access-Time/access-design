import { randomUUID } from "node:crypto";
import { lstat, realpath } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import path from "node:path";
import { screensFolder } from "@access-design/shared/pages";
import type { DesignChange } from "@access-design/shared/snapshot";
import { errorMessage } from "../commands/commandErrors.js";
import { isInsideFolder } from "../designFolder/isInsideFolder.js";
import { readDesignFolderData } from "../designFolder/readDesignFolderData.js";
import { watchDesignFolder, type ChangedPaths } from "../designFolder/watchDesignFolder.js";
import { hasKnownContentType } from "./contentTypes.js";

export interface ChangeEvents {
  /** The design folder data at the current revision. */
  current(): DesignChange;
  subscribe(request: IncomingMessage, response: ServerResponse): void;
  close(): void;
}

/**
 * Time between reads of a design folder that could not be read. Restoring
 * access to a folder, for example with chmod, does not always give a file event.
 */
const retryMilliseconds = 1_000;

/**
 * Watches the design folder and reads its data again after each burst of
 * changes that can change the pages, screens, or screen names. Resolves after
 * the first read. One read runs at a time. A read that fails keeps the last
 * data, sends the paths that no message named yet with that data, and tries
 * again. The next data that is read names every path that changed since the
 * last data that was read. When the first read fails, the data is empty and
 * carries the read error until a read succeeds. A burst that changes only
 * other files, such as stylesheets and images, is sent at once with the
 * current data.
 * When `screens` is a link to another folder in the design folder, a change in
 * that folder also counts as a change at the same place under `screens/`.
 */
export async function startChangeEvents(designDir: string): Promise<ChangeEvents> {
  const clients = new Set<ServerResponse>();
  let screensTarget = await linkedScreensFolder(designDir);
  let current: DesignChange = { instanceId: randomUUID(), revision: 0, pages: [], screens: [] };
  /** The paths that changed after the last read. `null` means that they are not known. */
  let unread: string[] | null = null;
  /** The paths in `unread` that no message has named yet. */
  let unsent: string[] | null = null;
  let firstRead = true;
  let reading = false;
  let failing = false;
  let closed = false;
  let retry: NodeJS.Timeout | undefined;

  const send = (client: ServerResponse, change: DesignChange): void => {
    client.write(`data: ${JSON.stringify(change)}\n\n`);
  };

  const publish = (paths: string[] | null): void => {
    current = { ...current, revision: current.revision + 1 };
    for (const client of clients) send(client, { ...current, paths });
  };

  const update = async (): Promise<void> => {
    if (reading) return;
    reading = true;
    clearTimeout(retry);
    try {
      while (!closed && (unread === null || unread.length > 0)) {
        const paths = unread;
        unread = [];
        const sending = unsent;
        unsent = [];
        const first = firstRead;
        firstRead = false;
        try {
          const data = await readDesignFolderData(designDir, { listUnreadableScreens: true });
          // The first read gives revision 0. A later one is a change.
          current = { instanceId: current.instanceId, revision: first ? 0 : current.revision + 1, ...data };
          failing = false;
        } catch (error) {
          unread = joinPaths(paths, unread);
          // Without earlier data, Studio shows why the folder could not be read.
          if (first) current = { ...current, readError: `Could not read the design folder: ${errorMessage(error)}` };
          // The changed screens and resources reload with the last data, so one
          // unreadable folder does not hold back edits to files that exist in
          // that data. Added, removed, and renamed screens wait for a read that
          // succeeds.
          const unsentPaths = joinPaths(sending, unsent);
          unsent = [];
          if (!first && !closed && (unsentPaths === null || unsentPaths.length > 0)) publish(unsentPaths);
          if (!failing) console.error(`access-design: could not read the design folder: ${errorMessage(error)}`);
          failing = true;
          if (!closed) retry = setTimeout(() => void update(), retryMilliseconds).unref();
          return;
        }
        if (!first) for (const client of clients) send(client, { ...current, paths });
      }
    } finally {
      reading = false;
    }
  };

  /**
   * Adds the `screens/` path of each path in the folder that the screens link
   * names. Watchers report the real folder, but Studio knows screens by their
   * `screens/` paths. The link is resolved again for each burst, and a new
   * target changes the screens folder itself.
   */
  const withLinkedScreensPaths = async (paths: string[]): Promise<string[]> => {
    const previous = screensTarget;
    screensTarget = await linkedScreensFolder(designDir);
    const target = screensTarget;
    const mapped = target === undefined ? paths : paths.flatMap((changedPath) => {
      const screensPath = pathUnderScreens(changedPath, target);
      return screensPath === undefined ? [changedPath] : [changedPath, screensPath];
    });
    return previous === screensTarget || mapped.includes(screensFolder) ? mapped : [...mapped, screensFolder];
  };

  const changed = async (reported: ChangedPaths): Promise<void> => {
    const paths = reported && (await withLinkedScreensPaths(reported));
    if (paths && !(await anyCanChangeData(designDir, paths))) {
      if (!closed) publish(paths);
      return;
    }
    unread = joinPaths(unread, paths ?? null);
    unsent = joinPaths(unsent, paths ?? null);
    void update();
  };

  const watcher = watchDesignFolder(
    designDir,
    (paths) => void changed(paths),
    (error) => console.error(`access-design: live updates stopped: ${error.message}`),
  );
  await update();

  return {
    current: () => current,
    subscribe(request, response) {
      response.writeHead(200, {
        "Content-Type": "text/event-stream; charset=utf-8",
        "Cache-Control": "no-store",
        Connection: "keep-alive",
      });
      if (request.method === "HEAD") {
        response.end();
        return;
      }
      // The first message opens the stream at once with the current state. A
      // Studio page at another instance or revision has missed changes.
      send(response, current);
      clients.add(response);
      request.on("close", () => clients.delete(response));
    },
    close() {
      closed = true;
      clearTimeout(retry);
      watcher.close();
      for (const client of clients) client.end();
      clients.clear();
    },
  };
}

/**
 * The folder that the `screens` link names, relative to the design folder with
 * forward slashes, when it is another folder inside the design folder. The
 * design folder itself is not a screens folder, so a link to it gives
 * `undefined`.
 */
async function linkedScreensFolder(designDir: string): Promise<string | undefined> {
  try {
    const realDesignDir = await realpath(designDir);
    const target = await realpath(path.join(designDir, screensFolder));
    if (!isInsideFolder(realDesignDir, target)) return undefined;
    const relative = path.relative(realDesignDir, target).split(path.sep).join("/");
    return relative === "" || relative === screensFolder ? undefined : relative;
  } catch {
    // Without a screens folder that can be resolved, there is nothing to map.
    return undefined;
  }
}

/**
 * The `screens/` path of a path in the linked folder `target`. Letter case and
 * Unicode normalization are ignored, as Studio ignores them. An extra match
 * only causes an extra read.
 */
function pathUnderScreens(changedPath: string, target: string): string | undefined {
  const comparable = (item: string): string => item.normalize("NFC").toLowerCase();
  const changedParts = changedPath.split("/");
  const targetParts = target.split("/");
  if (changedParts.length < targetParts.length) return undefined;
  if (!targetParts.every((part, index) => comparable(part) === comparable(changedParts[index] ?? ""))) return undefined;
  return [screensFolder, ...changedParts.slice(targetParts.length)].join("/");
}

/**
 * Both path lists in order, each path once, or `null` when either is not
 * known. A folder that stays unreadable can collect many saves of one file.
 */
function joinPaths(first: string[] | null, second: string[] | null): string[] | null {
  return first === null || second === null ? null : [...new Set([...first, ...second])];
}

async function anyCanChangeData(designDir: string, paths: string[]): Promise<boolean> {
  const results = await Promise.all(paths.map((changedPath) => canChangeData(designDir, changedPath)));
  return results.includes(true);
}

/**
 * True for a path that can change the pages, screens, or screen names: the screens
 * folder, or an item in it that is not an existing file of a known non-HTML
 * type. A page folder can have a name such as `Next.js`, and a removed item
 * can have been such a folder, so only a file that exists now is a resource.
 * Letter case is ignored, as common file systems ignore it.
 */
async function canChangeData(designDir: string, changedPath: string): Promise<boolean> {
  const comparable = changedPath.toLowerCase();
  if (comparable !== screensFolder && !comparable.startsWith(`${screensFolder}/`)) return false;
  if (comparable.endsWith(".html") || !hasKnownContentType(comparable)) return true;
  try {
    return !(await lstat(path.join(designDir, changedPath))).isFile();
  } catch {
    // Missing or unreadable: it may have been a page folder.
    return true;
  }
}
