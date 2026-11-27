import type { IncomingMessage, ServerResponse } from "node:http";
import type { DesignChange } from "../design/snapshot.js";
import { watchDesignFolder } from "../workspace/watchDesignFolder.js";

export interface ChangeEvents {
  /** Holds `response` open as a server-sent event stream until the client leaves. */
  subscribe(request: IncomingMessage, response: ServerResponse): void;
  close(): void;
}

/** Sends a new revision to every connected viewer after the design folder changes. */
export function startChangeEvents(designRoot: string): ChangeEvents {
  const clients = new Set<ServerResponse>();
  let revision = 0;

  const watcher = watchDesignFolder(
    designRoot,
    () => {
      revision += 1;
      const change: DesignChange = { revision };
      for (const client of clients) client.write(`data: ${JSON.stringify(change)}\n\n`);
    },
    (error) => console.error(`access-design: live updates stopped: ${error.message}`),
  );

  return {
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
      // An initial comment opens the stream at once in every browser.
      response.write(": connected\n\n");
      clients.add(response);
      request.on("close", () => clients.delete(response));
    },
    close() {
      watcher.close();
      for (const client of clients) client.end();
      clients.clear();
    },
  };
}
