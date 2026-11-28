import { open, readFile, realpath, stat } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { connect } from "node:net";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { designEventsPath, designFolderSnapshotPath, designResourcePrefix, screenSourcePath } from "@access-design/shared/snapshot";
import type { ScreenSource } from "@access-design/shared/screenSource";
import { readScreenMetadata } from "../parsing/screenMetadata.js";
import { readScreenDocument } from "../validation/screenDocument.js";
import { errorMessage } from "../commands/commandErrors.js";
import { isInsideFolder } from "../designFolder/isInsideFolder.js";
import { isMissingPath, readDesignFolder } from "../designFolder/readDesignFolder.js";
import { startChangeEvents, type ChangeEvents } from "./changeEvents.js";
import { contentTypeFor } from "./contentTypes.js";

export interface ServerOptions {
  designDir: string;
  studioDir: string;
  port: number;
}

export interface RunningServer {
  url: string;
  close(): Promise<void>;
}

export class PortInUseError extends Error {
  constructor(readonly port: number) {
    super(`Port ${port} is already in use.`);
  }
}

const loopbackHost = "127.0.0.1";

export async function startServer(options: ServerOptions): Promise<RunningServer> {
  const designDir = await realpath(options.designDir);
  const studioDir = await realpath(options.studioDir);

  if (options.port !== 0 && (await acceptsConnections(options.port))) throw new PortInUseError(options.port);

  let changes: ChangeEvents | undefined;
  const server = createServer((request, response) => {
    handleRequest(request, response, designDir, studioDir, changes).catch((error: unknown) => {
      console.error(`access-design: could not answer ${request.method} ${request.url}: ${errorMessage(error)}`);
      if (!response.headersSent) sendText(response, 500, "Internal error.");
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
  const activeChanges = startChangeEvents(designDir);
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

/** On macOS, SO_REUSEADDR can let a loopback listener take connections from an all-interface listener. Probe before binding. */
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
  designDir: string,
  studioDir: string,
  changes: ChangeEvents | undefined,
): Promise<void> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.setHeader("Allow", "GET, HEAD");
    sendText(response, 405, "Studio is read-only.");
    return;
  }

  const url = parseRequestUrl(request.url ?? "/");
  if (!url) {
    sendText(response, 400, "Invalid request URL.");
    return;
  }
  const { pathname, searchParams } = url;

  if (pathname === screenSourcePath) {
    const screenPath = searchParams.get("path") ?? "";
    const segments = screenPath.split("/");
    const filePath = screenPath.startsWith("screens/") && /\.html$/i.test(screenPath)
      && !segments.includes("..") && !screenPath.includes("\\")
      ? await resolveInside(designDir, segments.map(encodeURIComponent).join("/"))
      : undefined;
    if (!filePath) {
      sendText(response, 404, "Not found.");
      return;
    }
    const source = await readFile(filePath, "utf8");
    const document = readScreenDocument(source);
    const result: ScreenSource = { source, metadata: readScreenMetadata(document.head, path.basename(filePath)) };
    response.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    response.end(request.method === "HEAD" ? undefined : JSON.stringify(result));
    return;
  }

  if (pathname === designFolderSnapshotPath) {
    const snapshot = await readDesignFolder(designDir);
    response.writeHead(200, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
    response.end(request.method === "HEAD" ? undefined : JSON.stringify(snapshot));
    return;
  }

  if (pathname === designEventsPath && changes) {
    changes.subscribe(request, response);
    return;
  }

  if (pathname.startsWith(designResourcePrefix)) {
    await sendFile(request, response, designDir, pathname.slice(designResourcePrefix.length));
    return;
  }

  await sendFile(request, response, studioDir, pathname === "/" ? "index.html" : pathname.slice(1));
}

function parseRequestUrl(requestUrl: string): URL | undefined {
  try {
    return new URL(requestUrl, "http://localhost");
  } catch {
    return undefined;
  }
}

/** Reject paths outside root, including symlinks that leave it. */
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
  if (!isInsideFolder(root, candidate)) return undefined;

  try {
    const resolved = await realpath(candidate);
    if (!isInsideFolder(root, resolved)) return undefined;
    // The root itself counts as inside, and this check rejects it as a folder.
    return (await stat(resolved)).isFile() ? resolved : undefined;
  } catch (error) {
    if (isMissingPath(error)) return undefined;
    throw error;
  }
}

function sendText(response: ServerResponse, status: number, text: string): void {
  response.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
  response.end(text);
}
