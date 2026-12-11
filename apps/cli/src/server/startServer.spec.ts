import { chmod, mkdtemp, mkdir, rename, rm, symlink, writeFile, type FileHandle } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { Server as NetServer } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, vi } from "vitest";
import { NoFreePortError, PortInUseError, startServer } from "./startServer.js";

/** While `held` is set, the first read of the design folder waits for it. */
const firstRead = vi.hoisted(() => ({ held: undefined as Promise<void> | undefined }));
vi.mock("./changeEvents.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./changeEvents.js")>();
  return {
    ...actual,
    startChangeEvents: async (designDir: string) => {
      await firstRead.held;
      return actual.startChangeEvents(designDir);
    },
  };
});

/**
 * Runs `before` and `after` around the next open of a path that ends with
 * `suffix`, and keeps the handle that it opens.
 */
const opening = vi.hoisted(() => ({
  /** Runs around the next `times` opens (default 1) of a path that ends with `suffix`. */
  next: undefined as { suffix: string; times?: number; before(): Promise<void>; after(): Promise<void> } | undefined,
  handles: [] as FileHandle[],
}));
vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...actual,
    open: async (...args: Parameters<typeof actual.open>) => {
      const hook = opening.next;
      if (!hook || !String(args[0]).endsWith(hook.suffix)) return actual.open(...args);
      hook.times = (hook.times ?? 1) - 1;
      if (hook.times <= 0) opening.next = undefined;
      await hook.before();
      const handle = await actual.open(...args);
      opening.handles.push(handle);
      await hook.after();
      return handle;
    },
  };
});

const template = "<!doctype html><html><head><title>Studio</title></head><body></body></html>";

async function folder(onTestFinished: (cleanup: () => Promise<void>) => void, prefix: string): Promise<{ dir: string; designDir: string }> {
  const dir = await mkdtemp(path.join(tmpdir(), prefix));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const designDir = path.join(dir, ".design");
  await mkdir(designDir);
  return { dir, designDir };
}

/** The data element of an entry document, parsed. */
function entryData(html: string): unknown {
  const match = /<script type="application\/json" id="access-design-data">(.*?)<\/script>/s.exec(html);
  if (!match?.[1]) throw new Error(`No entry document data in ${html}`);
  return JSON.parse(match[1]);
}

test("identifies each design folder with a stable ID that does not reveal its path", async ({ onTestFinished }) => {
  const one = await folder(onTestFinished, "access-design-id-one-");
  const two = await folder(onTestFinished, "access-design-id-two-");
  const folderId = async (designDir: string): Promise<unknown> => {
    const server = await startServer({ designDir, template, port: 0 });
    try {
      return Reflect.get(entryData(await (await fetch(server.url)).text()) as object, "designFolderId");
    } finally {
      await server.close();
    }
  };
  const first = await folderId(one.designDir);
  expect(first).toMatch(/^[0-9a-f]{16,}$/);
  // A restart, or another spelling of the same folder, keeps the ID.
  expect(await folderId(one.designDir)).toBe(first);
  expect(await folderId(path.join(one.dir, "./.design/"))).toBe(first);
  expect(await folderId(two.designDir)).not.toBe(first);
});

test("answers / and /index.html with a live entry document of the current folder, never with index.html on disk", async ({ onTestFinished }) => {
  const { designDir } = await folder(onTestFinished, "access-design-entry-");
  await mkdir(path.join(designDir, "screens/booking"), { recursive: true });
  await writeFile(path.join(designDir, "screens/booking/a.html"), '<title>Choose</title><meta name="access-design-width" content="390">');
  await writeFile(path.join(designDir, "index.html"), "<p>Authored entry document</p>");
  const server = await startServer({ designDir, template, port: 0 });
  onTestFinished(() => server.close());

  // Other spellings of the same path, such as an encoded letter, a trailing
  // slash, or other letter case on a case-insensitive file system, also name it.
  for (const route of ["", "index.html", "?from=link", "%69ndex.html", "Index.html", "INDEX.HTML", "index.html/", "./index.html", "screens/../index.html"]) {
    const response = await fetch(`${server.url}${route}`);
    expect(response.status, route).toBe(200);
    expect(response.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(response.headers.get("cache-control")).toBe("no-store");
    const html = await response.text();
    expect(html).toContain("<title>Studio</title>");
    expect(entryData(html)).toEqual({
      pages: [{ path: "booking" }],
      screens: [{ path: "screens/booking/a.html", page: "booking", name: "Choose" }],
      kind: "live",
      live: { instanceId: expect.any(String), revision: 0 },
      designFolderId: expect.any(String),
    });
  }
  const head = await fetch(server.url, { method: "HEAD" });
  expect(head.status).toBe(200);
  expect(Number(head.headers.get("content-length"))).toBeGreaterThan(template.length);
  expect(await head.text()).toBe("");
  for (const method of ["POST", "PUT", "DELETE"]) expect((await fetch(server.url, { method })).status).toBe(405);
  for (const removed of ["api/design-folder", "api/screen?path=screens/booking/a.html", "design/screens/booking/a.html"]) {
    expect((await fetch(`${server.url}${removed}`)).status, removed).toBe(404);
  }
});

test("serves design files at the root, preserves bytes, and rejects escaping links, encoded traversal, invalid paths, and folders", async ({ onTestFinished }) => {
  const { dir, designDir } = await folder(onTestFinished, "access-design-files-");
  const bytes = Buffer.from([0, 1, 127, 255]);
  await writeFile(path.join(dir, "outside.bin"), "private");
  await mkdir(path.join(designDir, "folder"));
  await writeFile(path.join(designDir, "asset.bin"), bytes);
  await writeFile(path.join(designDir, "..x.bin"), bytes);
  await symlink(path.join(dir, "outside.bin"), path.join(designDir, "escape.bin"));
  const server = await startServer({ designDir, template, port: 0 });
  onTestFinished(() => server.close());

  const response = await fetch(`${server.url}asset.bin`);
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-cache");
  expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes);
  const dotted = await fetch(`${server.url}..x.bin`);
  expect(dotted.status).toBe(200);
  expect(Buffer.from(await dotted.arrayBuffer())).toEqual(bytes);
  const head = await fetch(`${server.url}asset.bin`, { method: "HEAD" });
  expect(head.status).toBe(200);
  expect(head.headers.get("content-length")).toBe("4");
  expect(await head.text()).toBe("");
  const absolute = encodeURIComponent(path.join(dir, "outside.bin"));
  for (const file of ["escape.bin", "%2e%2e%2f", "%2e%2e%2foutside.bin", absolute, "%ZZ", "%00", "folder", "missing.bin"]) {
    expect((await fetch(`${server.url}${file}`)).status, file).toBe(404);
  }
});

test("keeps an encoded separator inside one name, so it never reaches a file in a subfolder", async ({ onTestFinished }) => {
  const { designDir } = await folder(onTestFinished, "access-design-separators-");
  await mkdir(path.join(designDir, "screens"));
  await writeFile(path.join(designDir, "screens/home.html"), "<p>Home</p>");
  const server = await startServer({ designDir, template, port: 0 });
  onTestFinished(() => server.close());

  expect((await fetch(`${server.url}screens/home.html`)).status).toBe(200);
  for (const file of ["screens%2Fhome.html", "screens%2fhome.html", "screens%5Chome.html", "screens%5chome.html"]) {
    expect((await fetch(`${server.url}${file}`)).status, file).toBe(404);
  }
});

test.skipIf(process.platform === "win32")("serves a screen whose POSIX name holds a backslash through an encoded backslash", async ({ onTestFinished }) => {
  const { designDir } = await folder(onTestFinished, "access-design-backslash-");
  await mkdir(path.join(designDir, "screens"));
  await writeFile(path.join(designDir, "screens/a\\b.html"), "<p>A</p>");
  const server = await startServer({ designDir, template, port: 0 });
  onTestFinished(() => server.close());

  const response = await fetch(`${server.url}screens/a%5Cb.html`);
  expect(response.status).toBe(200);
  expect(await response.text()).toBe("<p>A</p>");
});

test("lets the browser keep a design file and checks with the server before it uses the kept copy", async ({ onTestFinished }) => {
  const { designDir } = await folder(onTestFinished, "access-design-etag-");
  const file = path.join(designDir, "font.woff2");
  await writeFile(file, "first");
  const server = await startServer({ designDir, template, port: 0 });
  onTestFinished(() => server.close());

  const first = await fetch(`${server.url}font.woff2`);
  const tag = first.headers.get("etag");
  expect(tag).toMatch(/^"[^"]+"$/);
  const unchanged = await fetch(`${server.url}font.woff2`, { headers: { "If-None-Match": tag! } });
  expect(unchanged.status).toBe(304);
  expect(unchanged.headers.get("etag")).toBe(tag);
  expect(unchanged.headers.get("cache-control")).toBe("no-cache");
  expect(await unchanged.text()).toBe("");
  expect((await fetch(`${server.url}font.woff2`, { headers: { "If-None-Match": `"other", ${tag!}` } })).status).toBe(304);
  expect((await fetch(`${server.url}font.woff2`, { headers: { "If-None-Match": "*" } })).status).toBe(304);
  expect((await fetch(`${server.url}font.woff2`, { headers: { "If-None-Match": `W/${tag!}` } })).status).toBe(304);

  await writeFile(file, "second version");
  const changed = await fetch(`${server.url}font.woff2`, { headers: { "If-None-Match": tag! } });
  expect(changed.status).toBe(200);
  expect(changed.headers.get("etag")).not.toBe(tag);
  expect(await changed.text()).toBe("second version");
});

test("never sends a file outside the design folder when a folder on its path becomes a link, and opens a replaced file again", async ({ onTestFinished }) => {
  const { dir, designDir } = await folder(onTestFinished, "access-design-swap-");
  await mkdir(path.join(designDir, "screens/page"), { recursive: true });
  await mkdir(path.join(dir, "outside"));
  await writeFile(path.join(designDir, "screens/page/a.html"), "public");
  await writeFile(path.join(dir, "outside/a.html"), "private");
  const server = await startServer({ designDir, template, port: 0 });
  onTestFinished(() => server.close());
  const page = path.join(designDir, "screens/page");
  const swapOut = async (): Promise<void> => {
    await rename(page, `${page}-real`);
    await symlink(path.join(dir, "outside"), page);
  };
  const swapBack = async (): Promise<void> => {
    await rm(page);
    await rename(`${page}-real`, page);
  };
  const suffix = path.join("screens", "page", "a.html");

  // The link stays while the file is sent.
  opening.next = { suffix, before: swapOut, after: async () => {} };
  const kept = await fetch(`${server.url}screens/page/a.html`);
  expect(kept.status).toBe(404);
  expect(await kept.text()).not.toContain("private");
  await swapBack();

  // The folder is back before the check after the open, so only the file identity
  // tells. The outside file is never sent; the file is opened again inside root.
  for (const method of ["GET", "HEAD"]) {
    opening.next = { suffix, before: swapOut, after: swapBack };
    const restored = await fetch(`${server.url}screens/page/a.html`, { method });
    expect(restored.status, method).toBe(200);
    expect(restored.headers.get("content-length"), method).toBe("6");
    expect(await restored.text()).toBe(method === "GET" ? "public" : "");
  }

  // When every attempt opens a different file, nothing is sent.
  for (const method of ["GET", "HEAD"]) {
    opening.next = { suffix, times: 2, before: swapOut, after: swapBack };
    const swapped = await fetch(`${server.url}screens/page/a.html`, { method });
    expect(swapped.status, method).toBe(404);
    expect(await swapped.text()).not.toContain("private");
  }

  // An editor that saves by renaming a new file over the old one gives the new file, not a 404.
  const file = path.join(page, "a.html");
  const saveByRename = async (): Promise<void> => {
    await writeFile(`${file}.tmp`, "updated");
    await rename(`${file}.tmp`, file);
  };
  opening.next = { suffix, before: async () => {}, after: saveByRename };
  const saved = await fetch(`${server.url}screens/page/a.html`);
  expect(saved.status).toBe(200);
  expect(await saved.text()).toBe("updated");
  await writeFile(file, "public");

  expect(opening.handles).toHaveLength(8);
  // A closed handle has no file descriptor.
  for (const handle of opening.handles) expect(handle.fd).toBe(-1);

  const unchanged = await fetch(`${server.url}screens/page/a.html`);
  expect(unchanged.status).toBe(200);
  expect(await unchanged.text()).toBe("public");
});

test("lists and serves screens through a screens link only when the link stays inside the design folder", async ({ onTestFinished }) => {
  const { dir, designDir } = await folder(onTestFinished, "access-design-linked-");
  await mkdir(path.join(designDir, "drafts"));
  await mkdir(path.join(dir, "private"));
  await writeFile(path.join(designDir, "drafts/home.html"), "<title>Home</title>");
  await writeFile(path.join(dir, "private/secret.html"), "<title>Secret</title>");
  const screens = path.join(designDir, "screens");
  await symlink(path.join(designDir, "drafts"), screens);
  const server = await startServer({ designDir, template, port: 0 });
  onTestFinished(() => server.close());
  const listed = async (): Promise<unknown> => {
    const data = entryData(await (await fetch(server.url)).text());
    return typeof data === "object" && data !== null && "screens" in data ? data.screens : undefined;
  };

  expect(await listed()).toEqual([{ path: "screens/home.html", page: "", name: "Home" }]);
  expect((await fetch(`${server.url}screens/home.html`)).status).toBe(200);

  await rm(screens);
  await symlink(path.join(dir, "private"), screens);
  // The link change reaches the data through the folder watcher.
  await expect.poll(listed, { timeout: 5_000 }).toEqual([]);
  expect((await fetch(`${server.url}screens/secret.html`)).status).toBe(404);
});

test.skipIf(process.getuid?.() === 0)("answers an unparsable request URL with 400 and hides unexpected failures behind a generic 500", async ({ onTestFinished }) => {
  const { designDir } = await folder(onTestFinished, "access-design-errors-");
  const locked = path.join(designDir, "locked.html");
  await writeFile(locked, "private");
  await chmod(locked, 0o000);
  const stderr = vi.spyOn(console, "error").mockImplementation(() => undefined);
  onTestFinished(() => stderr.mockRestore());
  const server = await startServer({ designDir, template, port: 0 });
  onTestFinished(() => server.close());

  const malformed = await fetch(`${server.url}/`);
  expect(malformed.status).toBe(400);
  expect(malformed.headers.get("content-type")).toBe("text/plain; charset=utf-8");
  expect(await malformed.text()).toBe("Invalid request URL.");
  expect(stderr).not.toHaveBeenCalled();

  const failed = await fetch(`${server.url}locked.html`);
  expect(failed.status).toBe(500);
  expect(await failed.text()).toBe("Internal error.");
  expect(stderr).toHaveBeenCalledOnce();
  expect(stderr).toHaveBeenCalledWith(expect.stringMatching(/^access-design: could not answer GET \/locked\.html: EACCES/));
});

test("answers 503 until the first read of the design folder ends", async ({ onTestFinished }) => {
  const { designDir } = await folder(onTestFinished, "access-design-starting-");
  const port = await freePort();
  let release = (): void => {};
  firstRead.held = new Promise((resolve) => { release = resolve; });
  onTestFinished(() => { release(); firstRead.held = undefined; });
  const starting = startServer({ designDir, template, port });

  const url = `http://127.0.0.1:${port}/`;
  // The server listens before the first read, so poll until it answers.
  await expect.poll(() => fetch(url).then((response) => response.status, () => 0)).toBe(503);
  for (const route of ["", "api/events", "asset.css"]) {
    const response = await fetch(`${url}${route}`);
    expect(response.status, route).toBe(503);
    expect(response.headers.get("cache-control")).toBe("no-store");
    expect(await response.text()).toBe("Access Design is starting.");
  }

  release();
  const server = await starting;
  onTestFinished(() => server.close());
  expect((await fetch(server.url)).status).toBe(200);
});

/**
 * A port that was free when checked. It is below the ports that macOS (49152
 * and up) and Linux (32768 and up) give to port 0 listeners, so a parallel
 * test cannot get it from the operating system before this test uses it.
 */
async function freePort(): Promise<number> {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const port = 20_000 + Math.floor(Math.random() * 10_000);
    const probe = createServer();
    const free = await new Promise<boolean>((resolve) => {
      probe.once("error", () => resolve(false));
      probe.listen(port, "127.0.0.1", () => resolve(true));
    });
    if (free) {
      await new Promise<void>((resolve) => probe.close(() => resolve()));
      return port;
    }
  }
  throw new Error("Could not find a free port.");
}

test.skipIf(process.getuid?.() === 0)("serves an entry document that says why the design folder could not be read", async ({ onTestFinished }) => {
  const { designDir } = await folder(onTestFinished, "access-design-unreadable-");
  await mkdir(path.join(designDir, "screens"));
  await chmod(path.join(designDir, "screens"), 0o000);
  onTestFinished(() => chmod(path.join(designDir, "screens"), 0o755));
  const stderr = vi.spyOn(console, "error").mockImplementation(() => undefined);
  onTestFinished(() => stderr.mockRestore());
  const server = await startServer({ designDir, template, port: 0 });
  onTestFinished(() => server.close());

  expect(entryData(await (await fetch(server.url)).text())).toEqual({
    pages: [],
    screens: [],
    kind: "live",
    live: { instanceId: expect.any(String), revision: 0, readError: expect.stringMatching(/^Could not read the design folder: .*EACCES/) },
    designFolderId: expect.any(String),
  });
});

/** Listens on 127.0.0.1:port and answers "other program". Rejects if the port is busy. */
async function holdPort(port: number): Promise<Server> {
  const holder = createServer((_request, response) => response.end("other program"));
  await new Promise<void>((resolve, reject) => {
    holder.once("error", reject);
    holder.listen(port, "127.0.0.1", () => resolve());
  });
  return holder;
}

function closeHolder(holder: Server): Promise<void> {
  return new Promise((resolve) => {
    holder.close(() => resolve());
    holder.closeAllConnections();
  });
}

/**
 * Holds `busy` consecutive ports and returns the first one. The `free` ports
 * after them were free when checked.
 */
async function holdConsecutivePorts(onTestFinished: (cleanup: () => Promise<void>) => void, busy: number, free = 1): Promise<number> {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const first = await freePort();
    if (first + busy + free - 1 > 65535) continue;
    const holders: Server[] = [];
    try {
      for (let port = first; port < first + busy; port += 1) holders.push(await holdPort(port));
      const checks: Server[] = [];
      try {
        for (let port = first + busy; port < first + busy + free; port += 1) checks.push(await holdPort(port));
      } finally {
        await Promise.all(checks.map(closeHolder));
      }
      onTestFinished(async () => {
        await Promise.all(holders.map(closeHolder));
      });
      return first;
    } catch {
      await Promise.all(holders.map(closeHolder));
    }
  }
  throw new Error(`Could not hold ${busy} consecutive ports with ${free} free ports after them.`);
}

async function refusesConnections(url: string): Promise<boolean> {
  return fetch(url).then(() => false, () => true);
}

test("serves on the requested port when it is free", async ({ onTestFinished }) => {
  const { designDir } = await folder(onTestFinished, "access-design-port-free-");
  const port = await freePort();
  const server = await startServer({ designDir, template, port });
  onTestFinished(() => server.close());
  expect(server.port).toBe(port);
  expect(server.url).toBe(`http://127.0.0.1:${port}/`);
});

test("uses the next port when the requested port is busy, and leaves the busy port to its owner", async ({ onTestFinished }) => {
  const { designDir } = await folder(onTestFinished, "access-design-port-next-");
  const busy = await holdConsecutivePorts(onTestFinished, 1);
  const server = await startServer({ designDir, template, port: busy, tryHigherPorts: true });
  let closed = false;
  onTestFinished(() => (closed ? Promise.resolve() : server.close()));
  expect(server.port).toBe(busy + 1);
  expect(server.url).toBe(`http://127.0.0.1:${busy + 1}/`);
  expect(await (await fetch(server.url)).text()).toContain("<title>Studio</title>");
  expect(await (await fetch(`http://127.0.0.1:${busy}/`)).text()).toBe("other program");
  await server.close();
  closed = true;
  expect(await refusesConnections(server.url)).toBe(true);
});

test("skips several busy ports in order", async ({ onTestFinished }) => {
  const { designDir } = await folder(onTestFinished, "access-design-port-several-");
  const busy = await holdConsecutivePorts(onTestFinished, 3);
  const server = await startServer({ designDir, template, port: busy, tryHigherPorts: true });
  onTestFinished(() => server.close());
  expect(server.port).toBe(busy + 3);
  expect(server.url).toBe(`http://127.0.0.1:${busy + 3}/`);
});

test("lets the operating system choose a port for port 0", async ({ onTestFinished }) => {
  const { designDir } = await folder(onTestFinished, "access-design-port-any-");
  const server = await startServer({ designDir, template, port: 0 });
  onTestFinished(() => server.close());
  expect(server.port).toBeGreaterThan(0);
  expect(server.url).toBe(`http://127.0.0.1:${server.port}/`);
  expect((await fetch(server.url)).status).toBe(200);
});

test("tries the next port when listening fails because the port was taken after the check", async ({ onTestFinished }) => {
  const { designDir } = await folder(onTestFinished, "access-design-port-race-");
  const port = await holdConsecutivePorts(onTestFinished, 0, 2);
  const listen = vi.spyOn(NetServer.prototype, "listen");
  onTestFinished(() => listen.mockRestore());
  listen.mockImplementationOnce(function (this: NetServer) {
    process.nextTick(() => this.emit("error", Object.assign(new Error(`listen EADDRINUSE: 127.0.0.1:${port}`), { code: "EADDRINUSE" })));
    return this;
  });
  const server = await startServer({ designDir, template, port, tryHigherPorts: true });
  onTestFinished(() => server.close());
  expect(server.port).toBe(port + 1);
  expect(listen).toHaveBeenCalledTimes(2);
  expect((await fetch(server.url)).status).toBe(200);
});

test("reports other listen errors without trying another port", async ({ onTestFinished }) => {
  const { designDir } = await folder(onTestFinished, "access-design-port-error-");
  const port = await freePort();
  const listen = vi.spyOn(NetServer.prototype, "listen");
  onTestFinished(() => listen.mockRestore());
  listen.mockImplementationOnce(function (this: NetServer) {
    process.nextTick(() => this.emit("error", Object.assign(new Error(`listen EACCES: permission denied 127.0.0.1:${port}`), { code: "EACCES" })));
    return this;
  });
  await expect(startServer({ designDir, template, port, tryHigherPorts: true })).rejects.toMatchObject({ code: "EACCES" });
  expect(listen).toHaveBeenCalledOnce();
});

test.for([
  { first: 65534, message: "Ports 65534 to 65535 are all in use." },
  { first: 65535, message: "Port 65535 is already in use, and there is no higher port." },
])("stops with a clear error when port $first and every higher port are busy", async ({ first, message }, { onTestFinished }) => {
  const { designDir } = await folder(onTestFinished, "access-design-port-end-");
  const holders: Server[] = [];
  onTestFinished(() => Promise.all(holders.map(closeHolder)).then(() => undefined));
  for (let port = first; port <= 65535; port += 1) holders.push(await holdPort(port));
  const starting = startServer({ designDir, template, port: first, tryHigherPorts: true });
  await expect(starting).rejects.toThrow(NoFreePortError);
  await expect(starting).rejects.toThrow(message);
});

test("reports a busy port without trying higher ports unless asked to", async ({ onTestFinished }) => {
  const { designDir } = await folder(onTestFinished, "access-design-port-given-");
  const busy = await holdConsecutivePorts(onTestFinished, 1);
  const starting = startServer({ designDir, template, port: busy });
  await expect(starting).rejects.toThrow(PortInUseError);
  await expect(starting).rejects.toThrow(`Port ${busy} is already in use.`);
  expect(await (await fetch(`http://127.0.0.1:${busy}/`)).text()).toBe("other program");
});

test("reports a port taken after the check without trying higher ports unless asked to", async ({ onTestFinished }) => {
  const { designDir } = await folder(onTestFinished, "access-design-port-given-race-");
  const port = await holdConsecutivePorts(onTestFinished, 0, 2);
  const listen = vi.spyOn(NetServer.prototype, "listen");
  onTestFinished(() => listen.mockRestore());
  listen.mockImplementationOnce(function (this: NetServer) {
    process.nextTick(() => this.emit("error", Object.assign(new Error(`listen EADDRINUSE: 127.0.0.1:${port}`), { code: "EADDRINUSE" })));
    return this;
  });
  await expect(startServer({ designDir, template, port })).rejects.toThrow(`Port ${port} is already in use.`);
  expect(listen).toHaveBeenCalledOnce();
});
