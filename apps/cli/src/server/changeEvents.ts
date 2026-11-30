import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { DesignChange } from "@access-design/shared/snapshot";
import { errorMessage } from "../commands/commandErrors.js";
import { readDesignFolderData } from "../designFolder/readDesignFolderData.js";
import { watchDesignFolder } from "../designFolder/watchDesignFolder.js";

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
 * changes. Resolves after the first read. One read runs at a time. A read that
 * fails keeps the last data and tries again, and the next data that is sent
 * names every path that changed since the last data that was sent.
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

  const update = async (): Promise<void> => {
    if (reading) return;
    reading = true;
    clearTimeout(retry);
    try {
      while (!closed && (unread === null || unread.length > 0)) {
        const paths = unread;
        unread = [];
        try {
          const data = await readDesignFolderData(designDir, { listUnreadableScreens: true });
          // The first read gives revision 0, even after a failure. A later one is a change.
          current = { instanceId: current.instanceId, revision: firstRead ? 0 : current.revision + 1, ...data };
          firstRead = false;
          failing = false;
        } catch (error) {
          firstRead = false;
          unread = paths === null || unread === null ? null : [...paths, ...unread];
          if (!failing) console.error(`access-design: could not read the design folder: ${errorMessage(error)}`);
          failing = true;
          retry = setTimeout(() => void update(), retryMilliseconds).unref();
          return;
        }
        if (current.revision > 0) for (const client of clients) send(client, { ...current, paths });
      }
    } finally {
      reading = false;
    }
  };

  const watcher = watchDesignFolder(
    designDir,
    (paths) => {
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
