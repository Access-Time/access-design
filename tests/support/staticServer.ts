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
 * `rootDir` below `mountPath` and answers a folder URL with its `index.html`.
 * It has no Access Design endpoints and no directory listings.
 */
export async function startStaticServer(rootDir: string, mountPath = "/"): Promise<StaticServer> {
  const requests: string[] = [];
  const server = createServer((request, response) => {
    const pathname = new URL(request.url ?? "/", "http://localhost").pathname;
    requests.push(pathname);
    const notFound = (): void => {
      response.writeHead(404, { "Content-Type": "text/plain" });
      response.end("Not found.");
    };
    if (!pathname.startsWith(mountPath)) return notFound();
    let relative = decodeURIComponent(pathname.slice(mountPath.length));
    if (relative === "" || relative.endsWith("/")) relative += "index.html";
    const filePath = path.resolve(rootDir, relative);
    if (!filePath.startsWith(rootDir + path.sep)) return notFound();
    stat(filePath)
      .then((info) => (info.isFile() ? readFile(filePath) : undefined))
      .then((contents) => {
        if (contents === undefined) return notFound();
        response.writeHead(200, {
          "Content-Type": contentTypes[path.extname(filePath)] ?? "application/octet-stream",
          "Cache-Control": "no-store",
        });
        response.end(contents);
      }, notFound);
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("The static server has no TCP address.");
  return {
    url: `http://127.0.0.1:${address.port}${mountPath}`,
    requests,
    close: () =>
      new Promise((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
        server.closeAllConnections();
      }),
  };
}
