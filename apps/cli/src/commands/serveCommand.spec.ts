import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { serveCommand } from "./serveCommand.js";

/**
 * While `from` is set, startServer acts as if every port from it up is busy.
 * Other test files hold the highest ports, so this file does not.
 */
const noFreePort = vi.hoisted(() => ({ from: undefined as number | undefined }));
vi.mock("../server/startServer.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../server/startServer.js")>();
  return {
    ...actual,
    startServer: (options: Parameters<typeof actual.startServer>[0]) =>
      noFreePort.from === undefined ? actual.startServer(options) : Promise.reject(new actual.NoFreePortError(noFreePort.from)),
  };
});

test("reports a missing design folder without starting Studio", async ({ onTestFinished }) => {
  const directory = await mkdtemp(path.join(tmpdir(), "access-design-serve-command-"));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  const stderr = vi.spyOn(console, "error").mockImplementation(() => undefined);
  onTestFinished(() => stderr.mockRestore());
  const designDir = path.join(directory, "missing");
  expect(await serveCommand({ designDir, studioDir: directory, port: 0, portGiven: true })).toBe(1);
  expect(stderr).toHaveBeenCalledWith(expect.stringContaining(`Design folder not found: ${designDir}`));
});

test("reports a missing Studio template clearly", async ({ onTestFinished }) => {
  const directory = await mkdtemp(path.join(tmpdir(), "access-design-serve-command-"));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  await expect(serveCommand({ designDir: directory, studioDir: directory, port: 0, portGiven: true })).rejects.toThrow(
    `The Studio template ${path.join(directory, "entry-document.html")} is missing. Build Access Design again, or reinstall the package.`,
  );
});

test("serves on the next port when the default port is busy, and leaves the existing server running", async ({ onTestFinished }) => {
  const directory = await mkdtemp(path.join(tmpdir(), "access-design-serve-command-"));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  await writeFile(path.join(directory, "entry-document.html"), "<head></head>");
  const other = await listenOnFreePortWithFreeNext(onTestFinished);
  const lines: string[] = [];
  const stdout = vi.spyOn(console, "log").mockImplementation((message: unknown) => {
    if (typeof message === "string") lines.push(message);
  });
  onTestFinished(() => stdout.mockRestore());
  const beforeTerminate = process.listenerCount("SIGTERM");
  const running = serveCommand({ designDir: directory, studioDir: directory, port: other, portGiven: false });
  onTestFinished(async () => {
    if (process.listenerCount("SIGTERM") > beforeTerminate) process.emit("SIGTERM");
    await running;
  });
  await expect.poll(() => lines.some((line) => line.startsWith("Open "))).toBe(true);
  expect(lines).toContain(`Port ${other} is already in use. Access Design uses port ${other + 1}.`);
  expect(lines).toContain(`Open http://127.0.0.1:${other + 1}/`);
  expect(await (await fetch(`http://127.0.0.1:${other}`)).text()).toBe("other program");
  process.emit("SIGTERM");
  expect(await running).toBe(0);
});

test("serves on a free requested port without a port message", async ({ onTestFinished }) => {
  const directory = await mkdtemp(path.join(tmpdir(), "access-design-serve-command-"));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  await writeFile(path.join(directory, "entry-document.html"), "<head></head>");
  const probe = createServer();
  await new Promise<void>((resolve) => probe.listen(0, "127.0.0.1", resolve));
  const address = probe.address();
  await new Promise<void>((resolve) => probe.close(() => resolve()));
  if (!address || typeof address === "string") throw new Error("The probe server has no TCP address.");
  const lines: string[] = [];
  const stdout = vi.spyOn(console, "log").mockImplementation((message: unknown) => {
    if (typeof message === "string") lines.push(message);
  });
  onTestFinished(() => stdout.mockRestore());
  const beforeTerminate = process.listenerCount("SIGTERM");
  const running = serveCommand({ designDir: directory, studioDir: directory, port: address.port, portGiven: true });
  onTestFinished(async () => {
    if (process.listenerCount("SIGTERM") > beforeTerminate) process.emit("SIGTERM");
    await running;
  });
  await expect.poll(() => lines.some((line) => line.startsWith("Open "))).toBe(true);
  expect(lines).toContain(`Open http://127.0.0.1:${address.port}/`);
  expect(lines.some((line) => line.includes("already in use"))).toBe(false);
  process.emit("SIGTERM");
  expect(await running).toBe(0);
});

test("reports a busy port given with --port and leaves its existing server running", async ({ onTestFinished }) => {
  const directory = await mkdtemp(path.join(tmpdir(), "access-design-serve-command-"));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  await writeFile(path.join(directory, "entry-document.html"), "<head></head>");
  const stderr = vi.spyOn(console, "error").mockImplementation(() => undefined);
  onTestFinished(() => stderr.mockRestore());
  const other = await listenOnFreePortWithFreeNext(onTestFinished);
  expect(await serveCommand({ designDir: directory, studioDir: directory, port: other, portGiven: true })).toBe(1);
  expect(stderr).toHaveBeenCalledExactlyOnceWith(
    `access-design: Port ${other} is already in use. Choose another port with --port <number>, or use --port 0 for any free port.`,
  );
  expect(await (await fetch(`http://127.0.0.1:${other}`)).text()).toBe("other program");
});

test("reports when the requested port and every higher port are busy", async ({ onTestFinished }) => {
  const directory = await mkdtemp(path.join(tmpdir(), "access-design-serve-command-"));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  await writeFile(path.join(directory, "entry-document.html"), "<head></head>");
  const stderr = vi.spyOn(console, "error").mockImplementation(() => undefined);
  onTestFinished(() => stderr.mockRestore());
  noFreePort.from = 65000;
  onTestFinished(() => { noFreePort.from = undefined; });
  expect(await serveCommand({ designDir: directory, studioDir: directory, port: 65000, portGiven: false })).toBe(1);
  expect(stderr).toHaveBeenCalledExactlyOnceWith(
    "access-design: Ports 65000 to 65535 are all in use. Choose a free port with --port <number>, or use --port 0 for any free port.",
  );
});

/**
 * Starts a server on a free port whose next port is also free, and returns the
 * busy port. The ports are below the ones that macOS (49152 and up) and Linux
 * (32768 and up) give to port 0 listeners, so a parallel test cannot get the
 * next port from the operating system.
 */
async function listenOnFreePortWithFreeNext(onTestFinished: (cleanup: () => Promise<void>) => void): Promise<number> {
  const listenOn = async (server: Server, port: number): Promise<boolean> =>
    new Promise((resolve) => {
      server.once("error", () => resolve(false));
      server.listen(port, "127.0.0.1", () => resolve(true));
    });
  const close = (server: Server): Promise<void> => new Promise((resolve) => server.close(() => resolve()));
  for (let attempt = 0; attempt < 50; attempt += 1) {
    const port = 20_000 + Math.floor(Math.random() * 10_000);
    const other = createServer((_request, response) => response.end("other program"));
    if (!(await listenOn(other, port))) continue;
    const next = createServer();
    if (await listenOn(next, port + 1)) {
      await close(next);
      onTestFinished(() => close(other));
      return port;
    }
    await close(other);
  }
  throw new Error("Could not find a free port with a free next port.");
}

test.each(["SIGINT", "SIGTERM"] as const)("serves the entry document and releases the server and listeners on %s", async (signal) => {
  const directory = await mkdtemp(path.join(tmpdir(), "access-design-command-lifecycle-"));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  const designDir = path.join(directory, ".design");
  const studioDir = path.join(directory, "studio");
  await mkdir(designDir);
  await mkdir(studioDir);
  await writeFile(path.join(studioDir, "entry-document.html"), "<!doctype html><html><head><title>Studio</title></head><body></body></html>");
  const beforeInterrupt = process.listeners("SIGINT");
  const beforeTerminate = process.listeners("SIGTERM");
  let url: string | undefined;
  const lines: string[] = [];
  const stdout = vi.spyOn(console, "log").mockImplementation((message: unknown) => {
    if (typeof message !== "string") return;
    lines.push(message);
    if (message.startsWith("Open ")) url = message.slice(5);
  });
  onTestFinished(() => stdout.mockRestore());
  const running = serveCommand({ designDir, studioDir, port: 0, portGiven: true });
  onTestFinished(async () => {
    if (process.listenerCount(signal) > (signal === "SIGINT" ? beforeInterrupt.length : beforeTerminate.length)) {
      process.emit(signal);
    }
    await running;
  });
  await expect.poll(() => url).toBeDefined();
  if (!url) throw new Error("The serve command did not print a URL.");
  expect(await (await fetch(url)).text()).toContain("<title>Studio</title>");
  // Port 0 never counts as moved to another port.
  expect(lines.some((line) => line.includes("already in use"))).toBe(false);
  expect(process.listenerCount("SIGINT")).toBe(beforeInterrupt.length + 1);
  expect(process.listenerCount("SIGTERM")).toBe(beforeTerminate.length + 1);
  process.emit(signal);
  expect(await running).toBe(0);
  expect(process.listeners("SIGINT")).toStrictEqual(beforeInterrupt);
  expect(process.listeners("SIGTERM")).toStrictEqual(beforeTerminate);
  await expect(fetch(url)).rejects.toThrow();
});
