import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { screensFolder } from "@access-design/shared/pages";
import type { DesignChange } from "@access-design/shared/snapshot";
import { errorMessage } from "../commands/commandErrors.js";
import { readDesignFolderData } from "../designFolder/readDesignFolderData.js";
import { watchDesignFolder } from "../designFolder/watchDesignFolder.js";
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
 * changes that can change the pages, screens, or metadata. Resolves after the
 * first read. One read runs at a time. A read that fails keeps the last data
 * and tries again, and the next data that is sent names every path that
 * changed since the last data that was sent. When the first read fails, the
 * data is empty and carries the read error until a read succeeds. A burst that changes only other
 * files, such as stylesheets and images, is sent at once with the current data.
 */
export async function startChangeEvents(designDir: string): Promise<ChangeEvents> {
  const clients = new Set<ServerResponse>();
  let current: DesignChange = { instanceId: randomUUID(), revision: 0, pages: [], screens: [] };
  /** The paths that changed after the last read. `null` means that they are not known. */
  let unread: string[] | null = null;
  let firstRead = true;
  let reading = false;
  let failing = false;
  let closed = false;
  let retry: NodeJS.Timeout | undefined;

  const send = (client: ServerResponse, change: DesignChange): void => {
    client.write(`data: ${JSON.stringify(change)}\n\n`);
  };

  const publish = (paths: string[]): void => {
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
        const first = firstRead;
        firstRead = false;
        try {
          const data = await readDesignFolderData(designDir, { listUnreadableScreens: true });
          // The first read gives revision 0. A later one is a change.
          current = { instanceId: current.instanceId, revision: first ? 0 : current.revision + 1, ...data };
          failing = false;
        } catch (error) {
          unread = paths === null || unread === null ? null : [...paths, ...unread];
          // Without earlier data, Studio shows why the folder could not be read.
          if (first) current = { ...current, readError: `Could not read the design folder: ${errorMessage(error)}` };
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

  const watcher = watchDesignFolder(
    designDir,
    (paths) => {
      // Before the first read ends, no Studio page has the data yet.
      if (paths && !paths.some(canChangeData)) {
        if (!firstRead) publish(paths);
        return;
      }
      unread = paths && unread ? [...unread, ...paths] : null;
      void update();
    },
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
 * True for a path that can change the pages, screens, or metadata: the screens
 * folder, or an item in it that is not a file of a known non-HTML type. A
 * removed item can be a folder, so a name without such an extension counts.
 * Letter case is ignored, as common file systems ignore it.
 */
function canChangeData(changedPath: string): boolean {
  const comparable = changedPath.toLowerCase();
  if (comparable !== screensFolder && !comparable.startsWith(`${screensFolder}/`)) return false;
  return comparable.endsWith(".html") || !hasKnownContentType(comparable);
}
