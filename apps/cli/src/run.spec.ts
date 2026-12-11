import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test as base, vi } from "vitest";
import { run } from "./run.js";

const test = base.extend<{ designDir: string }>({
  designDir: async ({}, use) => {
    const root = await mkdtemp(path.join(tmpdir(), "access-design-main-"));
    try {
      const designDir = path.join(root, ".design");
      await mkdir(path.join(designDir, "screens"), { recursive: true });
      await writeFile(path.join(designDir, "screens/home.html"), "<!doctype html><title>Home</title><p>Hello</p>");
      await use(designDir);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
});

/** Collects what the CLI prints, so the terminal stays quiet. */
function captureOutput() {
  let stderr = "";
  vi.spyOn(console, "log").mockImplementation(() => undefined);
  vi.spyOn(console, "error").mockImplementation((text: string) => { stderr += `${text}\n`; });
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  vi.spyOn(process.stderr, "write").mockImplementation((text) => { stderr += String(text); return true; });
  return { stderr: () => stderr };
}

afterEach(() => vi.restoreAllMocks());

test("returns the exit code of the command that ran", async ({ designDir }) => {
  captureOutput();
  expect(await run(["validate", designDir])).toBe(0);
  await writeFile(path.join(designDir, "screens/broken.html"), '<!doctype html><img src="missing.svg">');
  expect(await run(["validate", designDir])).toBe(1);
  expect(await run(["validate", path.join(designDir, "missing")])).toBe(2);
});

test("returns the exit code of serve, build, and export when they return one without throwing", async ({ designDir }) => {
  const output = captureOutput();
  const missingDir = path.join(designDir, "missing");
  expect(await run([missingDir])).toBe(1);
  expect(await run(["build", missingDir])).toBe(1);
  expect(await run(["export", "Home", "--design-folder", designDir, "-o", path.join(designDir, "..", "out.txt")])).toBe(1);
  expect(output.stderr()).toContain("access-design: Give an output path ending in .html.");
});

test.each([
  { argv: ["--help"], exitCode: 0 },
  { argv: ["--port", "http"], exitCode: 1 },
  { argv: ["validate", "one", "two"], exitCode: 2 },
])("returns the usage exit code for $argv", async ({ argv, exitCode }) => {
  captureOutput();
  expect(await run(argv)).toBe(exitCode);
});

test("reports an unexpected error from a command and returns one", async ({ designDir }) => {
  const output = captureOutput();
  const target = path.join(designDir, "..", "review.html");
  expect(await run(["export", "Missing", "--design-folder", designDir, "-o", target])).toBe(1);
  expect(output.stderr()).toContain('access-design: No screen matches "Missing".');
});
