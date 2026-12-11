import { mkdir, mkdtemp, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test as base, vi } from "vitest";
import { buildCommand } from "./buildCommand.js";

interface Folders {
  designDir: string;
  studioDir: string;
}

const test = base.extend<{ folders: Folders }>({
  folders: async ({}, use) => {
    const root = await mkdtemp(path.join(tmpdir(), "access-design-build-command-"));
    const designDir = path.join(root, ".design");
    const studioDir = path.join(root, "studio");
    try {
      await mkdir(path.join(designDir, "screens"), { recursive: true });
      await mkdir(studioDir);
      await writeFile(path.join(studioDir, "entry-document.html"), "<!doctype html><html><head><title>Canvas</title></head><body></body></html>");
      await use({ designDir, studioDir });
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
});

afterEach(() => vi.restoreAllMocks());

test("writes the entry document, reports it, and returns zero", async ({ folders }) => {
  const stdout = vi.spyOn(console, "log").mockImplementation(() => undefined);
  await writeFile(path.join(folders.designDir, "screens/home.html"), "<title>Home</title>");
  expect(await buildCommand(folders)).toBe(0);
  const target = path.join(folders.designDir, "index.html");
  expect(await readFile(target, "utf8")).toContain('{"kind":"static","pages":[],"screens":[{"path":"screens/home.html","page":"","name":"Home"}]}');
  expect(stdout).toHaveBeenCalledWith(`Built ${target} with 1 screen.`);
  expect(await buildCommand(folders)).toBe(0);
});

test("reports an authored entry document and returns one", async ({ folders }) => {
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  const stderr = vi.spyOn(console, "error").mockImplementation(() => undefined);
  await writeFile(path.join(folders.designDir, "index.html"), "<title>Mine</title>");
  expect(await buildCommand(folders)).toBe(1);
  expect(stderr).toHaveBeenCalledWith(expect.stringContaining("was not written by access-design build"));
  expect(await readFile(path.join(folders.designDir, "index.html"), "utf8")).toBe("<title>Mine</title>");
});

test("reports a missing design folder without creating it", async ({ folders }) => {
  const stderr = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const missing = path.join(folders.designDir, "missing");
  expect(await buildCommand({ ...folders, designDir: missing })).toBe(1);
  expect(stderr).toHaveBeenCalledWith(expect.stringContaining(`Design folder not found: ${missing}`));
  expect(await readdir(folders.designDir)).toEqual(["screens"]);
});

test("reports a missing Studio template clearly", async ({ folders }) => {
  const studioDir = path.join(folders.designDir, "no-studio");
  await expect(buildCommand({ ...folders, studioDir })).rejects.toThrow(
    `The Studio template ${path.join(studioDir, "entry-document.html")} is missing. Build Access Design again, or reinstall the package.`,
  );
  expect(await readdir(folders.designDir)).toEqual(["screens"]);
});
