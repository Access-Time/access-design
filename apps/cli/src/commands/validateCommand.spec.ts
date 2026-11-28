import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test as base, vi } from "vitest";
import { validateCommand } from "./validateCommand.js";

const test = base.extend<{ designDir: string }>({
  designDir: async ({}, use) => {
    const directory = await mkdtemp(path.join(tmpdir(), "access-design-validate-command-"));
    const designDir = path.join(directory, ".design");
    try {
      await mkdir(path.join(designDir, "screens"), { recursive: true });
      await use(designDir);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  },
});

afterEach(() => vi.restoreAllMocks());

test("prints a successful validation report and returns zero", async ({ designDir }) => {
  const stdout = vi.spyOn(console, "log").mockImplementation(() => undefined);
  await writeFile(path.join(designDir, "screens/home.html"), "<!doctype html><title>Home</title><p>Hello</p>");
  expect(await validateCommand(designDir)).toBe(0);
  expect(stdout).toHaveBeenCalledWith(expect.stringContaining("Checked 1 screen and 0 stylesheets"));
  expect(stdout).toHaveBeenCalledWith(expect.stringContaining("0 errors, 0 warnings."));
});

test("returns one when the report contains validation errors", async ({ designDir }) => {
  const stdout = vi.spyOn(console, "log").mockImplementation(() => undefined);
  await writeFile(path.join(designDir, "screens/home.html"), '<!doctype html><img src="missing.svg">');
  expect(await validateCommand(designDir)).toBe(1);
  expect(stdout).toHaveBeenCalledWith(expect.stringContaining("missing-resource"));
});

test("warnings do not fail validation", async ({ designDir }) => {
  const stdout = vi.spyOn(console, "log").mockImplementation(() => undefined);
  await writeFile(path.join(designDir, "screens/home.html"), "<title>Home</title><p>No doctype</p>");
  expect(await validateCommand(designDir)).toBe(0);
  expect(stdout).toHaveBeenCalledWith(expect.stringContaining("0 errors, 1 warning."));
});

test("a missing folder or a file path is a usage error", async ({ designDir }) => {
  const stderr = vi.spyOn(console, "error").mockImplementation(() => undefined);
  const missing = path.join(designDir, "missing");
  expect(await validateCommand(missing)).toBe(2);
  expect(stderr).toHaveBeenCalledWith(expect.stringContaining(`Design folder not found: ${missing}`));
  const file = path.join(designDir, "file.html");
  await writeFile(file, "<title>Home</title>");
  expect(await validateCommand(file)).toBe(2);
  expect(stderr).toHaveBeenCalledWith(expect.stringContaining(`The design folder path is not a folder: ${file}`));
});
