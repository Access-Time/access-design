import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, onTestFinished, test, vi } from "vitest";
import { serveCommand } from "./serveCommand.js";

test("reports a missing design folder without starting Studio", async ({ onTestFinished }) => {
  const directory = await mkdtemp(path.join(tmpdir(), "access-design-serve-command-"));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  const stderr = vi.spyOn(console, "error").mockImplementation(() => undefined);
  onTestFinished(() => stderr.mockRestore());
  const designDir = path.join(directory, "missing");
  expect(await serveCommand({ designDir, studioDir: directory, port: 0 })).toBe(1);
  expect(stderr).toHaveBeenCalledWith(expect.stringContaining(`Design folder not found: ${designDir}`));
});

test("reports a missing Studio template clearly", async ({ onTestFinished }) => {
  const directory = await mkdtemp(path.join(tmpdir(), "access-design-serve-command-"));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  await expect(serveCommand({ designDir: directory, studioDir: directory, port: 0 })).rejects.toThrow(
    `The Studio template ${path.join(directory, "entry-document.html")} is missing. Build Access Design again, or reinstall the package.`,
  );
});

test("reports an occupied port and leaves its existing server running", async ({ onTestFinished }) => {
  const directory = await mkdtemp(path.join(tmpdir(), "access-design-serve-command-"));
  onTestFinished(() => rm(directory, { recursive: true, force: true }));
  await writeFile(path.join(directory, "entry-document.html"), "<head></head>");
  const stderr = vi.spyOn(console, "error").mockImplementation(() => undefined);
  onTestFinished(() => stderr.mockRestore());
  const other = createServer((_request, response) => response.end("other program"));
  await new Promise<void>((resolve) => other.listen(0, "127.0.0.1", resolve));
  onTestFinished(() => new Promise<void>((resolve, reject) => other.close((error) => error ? reject(error) : resolve())));
  const address = other.address();
  if (!address || typeof address === "string") throw new Error("The test server has no TCP address.");
  expect(await serveCommand({ designDir: directory, studioDir: directory, port: address.port })).toBe(1);
  expect(stderr).toHaveBeenCalledWith(expect.stringContaining(`Port ${address.port} is already in use.`));
  expect(stderr).toHaveBeenCalledWith(expect.stringContaining("--port 0"));
  expect(await (await fetch(`http://127.0.0.1:${address.port}`)).text()).toBe("other program");
});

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
  const stdout = vi.spyOn(console, "log").mockImplementation((message: unknown) => {
    if (typeof message === "string" && message.startsWith("Open ")) url = message.slice(5);
  });
  onTestFinished(() => stdout.mockRestore());
  const running = serveCommand({ designDir, studioDir, port: 0 });
  onTestFinished(async () => {
    if (process.listenerCount(signal) > (signal === "SIGINT" ? beforeInterrupt.length : beforeTerminate.length)) {
      process.emit(signal);
    }
    await running;
  });
  await expect.poll(() => url).toBeDefined();
  if (!url) throw new Error("The serve command did not print a URL.");
  expect(await (await fetch(url)).text()).toContain("<title>Studio</title>");
  expect(process.listenerCount("SIGINT")).toBe(beforeInterrupt.length + 1);
  expect(process.listenerCount("SIGTERM")).toBe(beforeTerminate.length + 1);
  process.emit(signal);
  expect(await running).toBe(0);
  expect(process.listeners("SIGINT")).toStrictEqual(beforeInterrupt);
  expect(process.listeners("SIGTERM")).toStrictEqual(beforeTerminate);
  await expect(fetch(url)).rejects.toThrow();
});
