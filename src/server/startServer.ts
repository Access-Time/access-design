import { open, realpath, stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { connect } from "node:net";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { designEventsPath, designResourcePrefix, workspaceSnapshotPath } from "../design/snapshot.js";
import { isMissingPath, readWorkspace } from "../workspace/readWorkspace.js";
import { startChangeEvents, type ChangeEvents } from "./changeEvents.js";
import { contentTypeFor } from "./contentTypes.js";

export interface ServerOptions {
  designDir: string;
  viewerDir: string;
  port: number;
}

export interface RunningServer {
  url: string;
  close(): Promise<void>;
}

/** Thrown when the requested port is already in use. */
export class PortInUseError extends Error {
  constructor(readonly port: number) {
    super(`Port ${port} is already in use.`);
  }
}

const loopbackHost = "127.0.0.1";

/**
 * Starts a loopback-only HTTP server. It serves the built viewer, a read-only
 * workspace snapshot, change events, and files inside the design folder. It has
 * no write routes.
 */
export async function startServer(options: ServerOptions): Promise<RunningServer> {
  const designRoot = await realpath(options.designDir);
  const viewerRoot = await realpath(options.viewerDir);

  if (options.port !== 0 && (await acceptsConnections(options.port))) throw new PortInUseError(options.port);

  let changes: ChangeEvents | undefined;
  const server = createServer((request, response) => {
    handleRequest(request, response, designRoot, viewerRoot, changes).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      if (!response.headersSent) sendText(response, 500, `Internal error: ${message}`);
      else response.destroy();
    });
  });

  await new Promise<void>((resolve, reject) => {
    server.once("error", (error: NodeJS.ErrnoException) => {
      reject(error.code === "EADDRINUSE" ? new PortInUseError(options.port) : error);
    });
    server.listen(options.port, loopbackHost, () => resolve());
  });

  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("The server has no TCP address.");
  // Watch only after the port is ours, so a busy port leaves no watcher behind.
  const activeChanges = startChangeEvents(designRoot);
  changes = activeChanges;

  return {
    url: `http://${loopbackHost}:${address.port}/`,
    close: () =>
      new Promise((resolve, reject) => {
        activeChanges.close();
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      }),
  };
}

const probeTimeoutMilliseconds = 1_000;

/**
 * Tells whether a program already accepts connections on the loopback port.
 *
 * Node.js listens with SO_REUSEADDR. On macOS, that lets a 127.0.0.1 listener
 * start beside another program that listens on all interfaces, and then take
 * that program's loopback connections. Binding alone therefore does not prove
 * that the port is free. The probe only opens and closes one connection.
 */
function acceptsConnections(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ port, host: loopbackHost });
    socket.setTimeout(probeTimeoutMilliseconds);
    const finish = (inUse: boolean): void => {
      socket.destroy();
      resolve(inUse);
    };
    socket.once("connect", () => finish(true));
    // A loopback port without a listener refuses at once. No answer means a
    // listener that does not accept yet, so treat the port as busy.
    socket.once("timeout", () => finish(true));
    // Any other failure leaves the decision to listen().
    socket.once("error", () => finish(false));
  });
}

async function handleRequest(
  request: IncomingMessage,
  response: ServerResponse,
  designRoot: string,
  viewerRoot: string,
  changes: ChangeEvents | undefined,
): Promise<void> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.setHeader("Allow", "GET, HEAD");
    sendText(response, 405, "The viewer is read-only.");
    return;
  }

  const { pathname } = new URL(request.url ?? "/", "http://localhost");

  if (pathname === workspaceSnapshotPath) {
    const snapshot = await readWorkspace(designRoot);
    response.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    response.end(request.method === "HEAD" ? undefined : JSON.stringify(snapshot));
    return;
  }

  if (pathname === designEventsPath && changes) {
    changes.subscribe(request, response);
    return;
  }

  if (pathname.startsWith(designResourcePrefix)) {
    await sendFile(request, response, designRoot, pathname.slice(designResourcePrefix.length));
    return;
  }

  await sendFile(request, response, viewerRoot, pathname === "/" ? "index.html" : pathname.slice(1));
}

/** Sends a file inside `root`. Paths that leave `root`, including through symlinks, are not found. */
async function sendFile(
  request: IncomingMessage,
  response: ServerResponse,
  root: string,
  encodedPath: string,
): Promise<void> {
  const filePath = await resolveInside(root, encodedPath);
  if (filePath === undefined) {
    sendText(response, 404, "Not found.");
    return;
  }
  // Open before the headers, so a file that cannot be read gives an error
  // status instead of a broken 200 response.
  const handle = await open(filePath, "r");
  try {
    const info = await handle.stat();
    response.writeHead(200, {
      "Content-Type": contentTypeFor(filePath),
      "Content-Length": info.size,
      // Design files change while people review them. Never show stale bytes.
      "Cache-Control": "no-store",
    });
    if (request.method === "HEAD" || info.size === 0) {
      response.end();
      return;
    }
    // Send exactly the announced length, even if the file grows during the read.
    await pipeline(handle.createReadStream({ autoClose: false, start: 0, end: info.size - 1 }), response);
  } finally {
    await handle.close();
  }
}

async function resolveInside(root: string, encodedPath: string): Promise<string | undefined> {
  let relativePath: string;
  try {
    relativePath = decodeURIComponent(encodedPath);
  } catch {
    return undefined;
  }
  if (relativePath.includes("\0")) return undefined;

  const candidate = path.resolve(root, relativePath);
  if (!isInside(root, candidate)) return undefined;

  try {
    const resolved = await realpath(candidate);
    if (!isInside(root, resolved)) return undefined;
    return (await stat(resolved)).isFile() ? resolved : undefined;
  } catch (error) {
    if (isMissingPath(error)) return undefined;
    throw error;
  }
}

function isInside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return relative !== "" && !relative.startsWith("..") && !path.isAbsolute(relative);
}

function sendText(response: ServerResponse, status: number, text: string): void {
  response.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
  response.end(text);
}
