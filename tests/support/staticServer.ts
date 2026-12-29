import { readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import path from "node:path";

export interface StaticServer {
  /** The URL of the served folder. It ends with `/`. */
  url: string;
  /** Every requested path, in request order, including the mount path. */
  requests: string[];
  close(): Promise<void>;
}

const contentTypes: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".svg": "image/svg+xml",
  ".woff2": "font/woff2",
  ".png": "image/png",
};

/**
 * An ordinary static file server, like a static hosting provider. It serves
 * `rootDir` below `mountPath` and answers a folder URL with its `index.html`,
 * with or without a trailing `/`. Like some hosts, it does not redirect a
 * folder URL without `/`. It has no Access Design endpoints and no directory
 * listings. `headers` adds to or replaces the default response headers of a
 * served file.
 */
export async function startStaticServer(
  rootDir: string,
  mountPath = "/",
  headers: Record<string, string> = {},
): Promise<StaticServer> {
  const requests: string[] = [];
  const server = createServer((request, response) => {
    const pathname = new URL(request.url ?? "/", "http://localhost").pathname;
    requests.push(pathname);
    const reply = (status: 400 | 404, message: string): void => {
      response.writeHead(status, { "Content-Type": "text/plain" });
      response.end(message);
    };
    const notFound = (): void => reply(404, "Not found.");
    const relative = mountedPath(pathname, mountPath);
    if (relative === undefined) return notFound();
    let decoded: string;
    try {
      decoded = decodeURIComponent(relative);
    } catch {
      return reply(400, "Bad request.");
    }
    const filePath = path.resolve(rootDir, decoded);
    if (filePath !== rootDir && !filePath.startsWith(rootDir + path.sep)) return notFound();
    readServedFile(filePath)
      .then((served) => {
        if (served === undefined) return notFound();
        response.writeHead(200, {
          "Content-Type": contentTypes[path.extname(served.filePath)] ?? "application/octet-stream",
          "Cache-Control": "no-store",
          ...headers,
        });
        response.end(served.contents);
      }, notFound);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const close = (): Promise<void> =>
    new Promise((resolve, reject) => {
      server.close((error) => (error ? reject(error) : resolve()));
      server.closeAllConnections();
    });
  const address = server.address();
  if (address === null || typeof address === "string") {
    await close();
    throw new Error("The static server has no TCP address.");
  }
  return { url: `http://127.0.0.1:${address.port}${mountPath}`, requests, close };
}

/** The request path below `mountPath`, or `undefined` outside it. The mount path without its `/` is the folder too. */
function mountedPath(pathname: string, mountPath: string): string | undefined {
  if (pathname === mountPath.slice(0, -1)) return "";
  return pathname.startsWith(mountPath) ? pathname.slice(mountPath.length) : undefined;
}

/** Reads a file, or the `index.html` of a folder. */
async function readServedFile(filePath: string): Promise<{ filePath: string; contents: Buffer } | undefined> {
  const info = await stat(filePath);
  if (info.isDirectory()) return readServedFile(path.join(filePath, "index.html"));
  return info.isFile() ? { filePath, contents: await readFile(filePath) } : undefined;
}
