import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { DesignChange } from "@access-design/shared/snapshot";
import { watchDesignFolder } from "../designFolder/watchDesignFolder.js";

export interface ChangeEvents {
  subscribe(request: IncomingMessage, response: ServerResponse): void;
  close(): void;
}

export function startChangeEvents(designDir: string): ChangeEvents {
  const clients = new Set<ServerResponse>();
  const instanceId = randomUUID();
  let revision = 0;

  const watcher = watchDesignFolder(
    designDir,
    (paths) => {
      revision += 1;
      const change: DesignChange = { instanceId, revision, paths: paths ?? null };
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
      // The first message opens the stream at once and tells Studio the
      // instance ID and current revision. A Studio page that reconnects to another
      // instance or with another revision has missed changes and reads everything again.
      const hello: DesignChange = { instanceId, revision };
      response.write(`data: ${JSON.stringify(hello)}\n\n`);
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
