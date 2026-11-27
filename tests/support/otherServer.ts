import { createServer, type Server } from "node:http";

export interface OtherServer {
  server: Server;
  port: number;
  close(): Promise<void>;
}

/**
 * Starts an unrelated HTTP server that answers "other program", on a free port.
 * Without `host`, it listens on all interfaces, as Node.js servers do by default.
 * Tests use it to show that the viewer never takes or stops another program's port.
 */
export async function startOtherServer(host?: string): Promise<OtherServer> {
  const server = createServer((_request, response) => response.end("other program"));
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, host, () => resolve());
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
