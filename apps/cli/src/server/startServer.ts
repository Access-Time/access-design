import { createHash } from "node:crypto";
import type { BigIntStats } from "node:fs";
import { open, realpath, stat, type FileHandle } from "node:fs/promises";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { connect } from "node:net";
import path from "node:path";
import { pipeline } from "node:stream/promises";
import { decodeDesignPath } from "@access-design/shared/designPaths";
import { entryDocumentName } from "@access-design/shared/entryDocument";
import { designEventsPath } from "@access-design/shared/snapshot";
import { errorMessage } from "../commands/commandErrors.js";
import { isInsideFolder } from "../designFolder/isInsideFolder.js";
import { isMissingPath } from "../designFolder/readDesignFolder.js";
import { createEntryDocument } from "../entryDocument/entryDocument.js";
import { startChangeEvents, type ChangeEvents } from "./changeEvents.js";
import { contentTypeFor } from "./contentTypes.js";

export interface ServerOptions {
  designDir: string;
  /** The Studio template of the entry document. */
  template: string;
  port: number;
  /** When the port is busy, serve on the next free port instead of failing. */
  tryHigherPorts?: boolean;
}

export interface RunningServer {
  url: string;
  /** The port that the server listens on. It can be higher than the requested port. */
  port: number;
  close(): Promise<void>;
}

const highestPort = 65535;

export class PortInUseError extends Error {
  constructor(readonly port: number) {
    super(`Port ${port} is already in use.`);
  }
}

/** The requested port and every higher port are in use. */
export class NoFreePortError extends Error {
  constructor(readonly firstPort: number) {
    super(
      firstPort === highestPort
        ? `Port ${highestPort} is already in use, and there is no higher port.`
        : `Ports ${firstPort} to ${highestPort} are all in use.`,
    );
  }
}

const loopbackHost = "127.0.0.1";

export async function startServer(options: ServerOptions): Promise<RunningServer> {
  const designDir = await realpath(options.designDir);
  const designFolderId = createHash("sha256").update(designDir).digest("hex").slice(0, 32);

  let changes: ChangeEvents | undefined;
  const server = createServer((request, response) => {
    handleRequest(request, response, designDir, designFolderId, options.template, changes).catch((error: unknown) => {
      console.error(`access-design: could not answer ${request.method} ${request.url}: ${errorMessage(error)}`);
      if (!response.headersSent) sendText(response, 500, "Internal error.");
      else response.destroy();
    });
  });

  await listenFromPort(server, options.port, options.tryHigherPorts ?? false);

  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("The server has no TCP address.");
  // Watch only after the port is ours, so a busy port leaves no watcher behind.
  const activeChanges = await startChangeEvents(designDir);
  changes = activeChanges;

  return {
    url: `http://${loopbackHost}:${address.port}/`,
    port: address.port,
    close: () =>
      new Promise((resolve, reject) => {
        activeChanges.close();
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      }),
  };
}

/**
 * Listens on `firstPort`, or with `tryHigherPorts` on the first free port from
 * `firstPort` up. Port 0 lets the operating system choose a free port.
 */
async function listenFromPort(server: Server, firstPort: number, tryHigherPorts: boolean): Promise<void> {
  if (firstPort === 0) {
    await listen(server, 0);
    return;
  }
  const lastPort = tryHigherPorts ? highestPort : firstPort;
  for (let port = firstPort; port <= lastPort; port += 1) {
    if (await acceptsConnections(port)) continue;
    if (await listen(server, port)) return;
  }
  throw tryHigherPorts ? new NoFreePortError(firstPort) : new PortInUseError(firstPort);
}

/** True when the server listens on `port`, false when another listener has it. */
function listen(server: Server, port: number): Promise<boolean> {
  return new Promise((resolve, reject) => {
    const onListening = (): void => {
      server.off("error", onError);
      resolve(true);
    };
    // Remove the listening handler too, so that a later attempt on the same server does not run it.
    const onError = (error: NodeJS.ErrnoException): void => {
      server.off("listening", onListening);
      if (error.code === "EADDRINUSE" && port !== 0) resolve(false);
      else reject(error);
    };
    server.once("listening", onListening);
    server.once("error", onError);
    server.listen(port, loopbackHost);
  });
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
  designFolderId: string,
  template: string,
  changes: ChangeEvents | undefined,
): Promise<void> {
  if (request.method !== "GET" && request.method !== "HEAD") {
    response.setHeader("Allow", "GET, HEAD");
    sendText(response, 405, "Studio is read-only.");
    return;
  }

  const pathname = parseRequestPath(request.url ?? "/");
  if (pathname === undefined) {
    sendText(response, 400, "Invalid request URL.");
    return;
  }
  // The URL is printed only after the first read of the design folder.
  if (!changes) {
    sendText(response, 503, "Access Design is starting.");
    return;
  }

  if (pathname === designEventsPath) {
    changes.subscribe(request, response);
    return;
  }

  // The entry document always comes from the current data, so an index.html
  // in the design folder is not served here.
  const requested = designFolderPath(designDir, pathname.slice(1));
  if (requested !== undefined && isEntryDocumentPath(designDir, requested)) {
    const { instanceId, revision, readError, pages, screens } = changes.current();
    const live = readError === undefined ? { instanceId, revision } : { instanceId, revision, readError };
    const html = createEntryDocument(template, { kind: "live", pages, screens, live, designFolderId });
    response.writeHead(200, {
      "Content-Type": contentTypeFor(entryDocumentName),
      "Content-Length": Buffer.byteLength(html),
      "Cache-Control": "no-store",
    });
    response.end(request.method === "HEAD" ? undefined : html);
    return;
  }

  await sendFile(request, response, designDir, requested);
}

/**
 * True for the design folder itself and for its entry document. Paths compare
 * without letter case and Unicode normalization differences, because common
 * file systems ignore them.
 */
function isEntryDocumentPath(designDir: string, requested: string): boolean {
  const comparable = (filePath: string): string => filePath.normalize("NFC").toLowerCase();
  return requested === designDir || comparable(requested) === comparable(path.join(designDir, entryDocumentName));
}

function parseRequestPath(requestUrl: string): string | undefined {
  try {
    return new URL(requestUrl, "http://localhost").pathname;
  } catch {
    return undefined;
  }
}

async function sendFile(request: IncomingMessage, response: ServerResponse, root: string, candidate: string | undefined): Promise<void> {
  const file = candidate === undefined ? undefined : await openInside(root, candidate);
  if (file === undefined) {
    sendText(response, 404, "Not found.");
    return;
  }
  const { handle, info } = file;
  try {
    const size = Number(info.size);
    const tag = entityTag(info);
    // Design files change while people review them. The browser can keep a
    // copy, such as a font that many screens use, but checks it every time.
    const caching = { "Cache-Control": "no-cache", ETag: tag };
    if (matchesEntityTag(request.headers["if-none-match"], tag)) {
      response.writeHead(304, caching);
      response.end();
      return;
    }
    response.writeHead(200, { "Content-Type": contentTypeFor(file.path), "Content-Length": size, ...caching });
    if (request.method === "HEAD" || size === 0) {
      response.end();
      return;
    }
    // Send exactly the announced length, even if the file grows during the read.
    await pipeline(handle.createReadStream({ autoClose: false, start: 0, end: size - 1 }), response);
  } finally {
    await handle.close();
  }
}

/**
 * The absolute path that an encoded URL path names in root, or `undefined`
 * for a path that is invalid or outside root. An encoded separator such as
 * `%2F` stays inside one name, as it does for screen links and `validate`.
 */
function designFolderPath(root: string, encodedPath: string): string | undefined {
  const decoded = decodeDesignPath(encodedPath);
  if (decoded.kind !== "path" || decoded.path.includes("\0")) return undefined;
  // A decoded "\\" is a character of a name. On Windows, a name cannot hold it, and path.resolve would split there.
  if (path.sep === "\\" && decoded.path.includes("\\")) return undefined;
  const candidate = path.resolve(root, decoded.path);
  return isInsideFolder(root, candidate) ? candidate : undefined;
}

/** Rejects folders, missing files, and symlinks that leave root. */
async function resolveFile(root: string, candidate: string): Promise<{ path: string; info: BigIntStats } | undefined> {
  try {
    const resolved = await realpath(candidate);
    if (!isInsideFolder(root, resolved)) return undefined;
    // The root itself counts as inside, and this check rejects it as a folder.
    const info = await stat(resolved, { bigint: true });
    return info.isFile() ? { path: resolved, info } : undefined;
  } catch (error) {
    if (isMissingPath(error)) return undefined;
    throw error;
  }
}

/** Most times to open a file: one open, and one more if the file changes between the check and the open. */
const openAttempts = 2;

/**
 * Opens the file that candidate names inside root, or returns `undefined`. A
 * folder on the path can become a link that leaves root between the check and
 * the open, so the opened file is served only if a check after the open still
 * names the same file inside root. An editor that saves by renaming a new file
 * over the old one also changes the file, so a mismatch opens the file again.
 * The file is opened before the headers are sent, so a file that cannot be
 * read gives an error status instead of a broken 200 response.
 */
async function openInside(root: string, candidate: string): Promise<{ path: string; handle: FileHandle; info: BigIntStats } | undefined> {
  for (let attempt = 0; attempt < openAttempts; attempt += 1) {
    const file = await resolveFile(root, candidate);
    if (file === undefined) return undefined;
    const handle = await open(file.path, "r");
    let handedOff = false;
    try {
      const info = await handle.stat({ bigint: true });
      const named = await resolveFile(root, candidate);
      if (named === undefined) return undefined;
      if (isSameFile(named.info, info)) {
        handedOff = true;
        return { path: file.path, handle, info };
      }
    } finally {
      if (!handedOff) await handle.close();
    }
  }
  return undefined;
}

/** Changes when the file is replaced, resized, or written. */
function entityTag(info: BigIntStats): string {
  return `"${info.ino.toString(36)}-${info.size.toString(36)}-${info.mtimeNs.toString(36)}"`;
}

function matchesEntityTag(header: string | undefined, tag: string): boolean {
  if (header === undefined) return false;
  return header.split(",").some((candidate) => {
    const value = candidate.trim();
    return value === "*" || value === tag || value === `W/${tag}`;
  });
}

function isSameFile(a: BigIntStats, b: BigIntStats): boolean {
  return a.dev === b.dev && a.ino === b.ino;
}

function sendText(response: ServerResponse, status: number, text: string): void {
  response.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
  response.end(text);
}
