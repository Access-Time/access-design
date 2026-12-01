import { createServer, type Server } from "node:http";

export interface OtherServer {
  server: Server;
  port: number;
  close(): Promise<void>;
}

/**
 * Starts an unrelated HTTP server that answers "other program", on a free port.
 * Without `host`, it listens on all interfaces, as Node.js servers do by default.
 * Tests use it to show that Studio never takes or stops another program's port.
 */
export function startOtherServer(host?: string): Promise<OtherServer> {
  return listenOther(0, host);
}

/** Starts the same unrelated server on 127.0.0.1 at `port`. Rejects if the port is busy. */
export function holdPort(port: number): Promise<OtherServer> {
  return listenOther(port, "127.0.0.1");
}

async function listenOther(port: number, host: string | undefined): Promise<OtherServer> {
  const server = createServer((_request, response) => response.end("other program"));
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => resolve());
  });
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("The other server has no TCP address.");
  return {
    server,
    port: address.port,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      }),
  };
}
