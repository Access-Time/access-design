import type { BigIntStats } from "node:fs";
import { open, realpath, stat, type FileHandle } from "node:fs/promises";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { connect } from "node:net";
import path from "node:path";
import { pipeline } from "node:stream/promises";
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

  if (options.port !== 0 && (await acceptsConnections(options.port))) throw new PortInUseError(options.port);

  let changes: ChangeEvents | undefined;
  const server = createServer((request, response) => {
    handleRequest(request, response, designDir, options.template, changes).catch((error: unknown) => {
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
  const activeChanges = await startChangeEvents(designDir);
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
    const html = createEntryDocument(template, { pages, screens, live });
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
    response.writeHead(200, {
      "Content-Type": contentTypeFor(file.path),
      "Content-Length": size,
      // Design files change while people review them. Never show stale bytes.
      "Cache-Control": "no-store",
    });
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

/** The absolute path that an encoded URL path names in root, or `undefined` for a path that is invalid or outside root. */
function designFolderPath(root: string, encodedPath: string): string | undefined {
  let relativePath: string;
  try {
    relativePath = decodeURIComponent(encodedPath);
  } catch {
    return undefined;
  }
  if (relativePath.includes("\0")) return undefined;
  const candidate = path.resolve(root, relativePath);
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

/** Most times to open a file: one open, and one more if the file changes or is removed between the check and the open. */
const openAttempts = 2;

/**
 * Opens the file that candidate names inside root, or returns `undefined`. A
 * folder on the path can become a link that leaves root between the check and
 * the open, so the opened file is served only if a check after the open still
 * names the same file inside root. An editor that saves by renaming a new file
 * over the old one, or by removing the old file first, also changes the file,
 * so a mismatch or a missing file opens the file again.
 * The file is opened before the headers are sent, so a file that cannot be
 * read gives an error status instead of a broken 200 response.
 *
 * Known limit: each check resolves the path and reads the file identity in two
 * steps. A local user who can write in the design folder, and who swaps a
 * folder on the path at exactly the right moments of both checks, can still
 * make the server send a file outside it. Node.js has no portable way to open
 * a path without following links. The server listens only on 127.0.0.1.
 */
async function openInside(root: string, candidate: string): Promise<{ path: string; handle: FileHandle; info: BigIntStats } | undefined> {
  for (let attempt = 0; attempt < openAttempts; attempt += 1) {
    const file = await resolveFile(root, candidate);
    if (file === undefined) return undefined;
    let handle: FileHandle;
    try {
      handle = await open(file.path, "r");
    } catch (error) {
      if (isMissingPath(error)) continue;
      throw error;
    }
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

function isSameFile(a: BigIntStats, b: BigIntStats): boolean {
  return a.dev === b.dev && a.ino === b.ino;
}

function sendText(response: ServerResponse, status: number, text: string): void {
  response.writeHead(status, { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" });
  response.end(text);
}
