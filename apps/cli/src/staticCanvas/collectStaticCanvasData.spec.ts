import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test as base } from "vitest";
import { collectStaticCanvasData } from "./collectStaticCanvasData.js";

const test = base.extend<{ designDir: string }>({
  designDir: async ({}, use) => {
    const dir = await mkdtemp(path.join(tmpdir(), "access-design-static-data-"));
    try {
      await use(dir);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
});

async function write(designDir: string, file: string, text: string): Promise<void> {
  await mkdir(path.dirname(path.join(designDir, file)), { recursive: true });
  await writeFile(path.join(designDir, file), text);
}

test("lists nested and empty pages, and each screen with its metadata, in path order", async ({ designDir }) => {
  await write(designDir, "screens/sign-in/reset/mobile.html", '<title>Reset</title><meta name="access-design-width" content="390">');
  await write(designDir, "screens/overview.html", '<meta name="access-design-height" content="0">');
  await mkdir(path.join(designDir, "screens/archive"));
  // Files outside screens/, such as an earlier entry document, are not screens.
  await write(designDir, "index.html", "<title>Entry</title>");

  const data = await collectStaticCanvasData(designDir);
  expect(data.pages).toEqual([{ path: "archive" }, { path: "sign-in" }, { path: "sign-in/reset" }]);
  expect(data.screens.map(({ path, page, metadata }) => ({ path, page, name: metadata.name, size: metadata.size }))).toEqual([
    { path: "screens/overview.html", page: "", name: "Overview", size: {} },
    { path: "screens/sign-in/reset/mobile.html", page: "sign-in/reset", name: "Reset", size: { width: 390 } },
  ]);
  expect(data.screens[0]?.metadata.diagnostics).toMatchObject([{ code: "invalid-dimension-metadata", axis: "height" }]);
});

test("gives no pages or screens without a screens folder", async ({ designDir }) => {
  expect(await collectStaticCanvasData(designDir)).toEqual({ pages: [], screens: [] });
});

test.skipIf(process.getuid?.() === 0)("names a screen that cannot be read", async ({ designDir }) => {
  await write(designDir, "screens/locked.html", "<title>Locked</title>");
  await chmod(path.join(designDir, "screens/locked.html"), 0o000);
  await expect(collectStaticCanvasData(designDir)).rejects.toThrow("Could not read screens/locked.html");
});
