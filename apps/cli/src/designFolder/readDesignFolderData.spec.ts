import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test as base, vi } from "vitest";
import { readDesignFolderData } from "./readDesignFolderData.js";

/** Runs after the folder is listed and before the screens are read, as a change during the read would. */
const listing = vi.hoisted(() => ({ afterList: async (): Promise<void> => {} }));
vi.mock("./readDesignFolder.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./readDesignFolder.js")>();
  return {
    ...actual,
    readDesignFolder: async (designDir: string) => {
      const snapshot = await actual.readDesignFolder(designDir);
      await listing.afterList();
      return snapshot;
    },
  };
});
afterEach(() => {
  listing.afterList = async () => {};
});

const test = base.extend<{ designDir: string }>({
  designDir: async ({}, use) => {
    const dir = await mkdtemp(path.join(tmpdir(), "access-design-folder-data-"));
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

  const data = await readDesignFolderData(designDir);
  expect(data.pages).toEqual([{ path: "archive" }, { path: "sign-in" }, { path: "sign-in/reset" }]);
  expect(data.screens.map(({ path, page, metadata }) => ({ path, page, name: metadata.name, size: metadata.size }))).toEqual([
    { path: "screens/overview.html", page: "", name: "Overview", size: {} },
    { path: "screens/sign-in/reset/mobile.html", page: "sign-in/reset", name: "Reset", size: { width: 390 } },
  ]);
  expect(data.screens[0]?.metadata.diagnostics).toMatchObject([{ code: "invalid-dimension-metadata", axis: "height" }]);
});

test("gives no pages or screens without a screens folder", async ({ designDir }) => {
  expect(await readDesignFolderData(designDir)).toEqual({ pages: [], screens: [] });
});

test.skipIf(process.getuid?.() === 0)("names a screen that cannot be read, or lists it by its file name when asked", async ({ designDir }) => {
  await write(designDir, "screens/locked_screen.html", '<title>Locked</title><meta name="access-design-width" content="390">');
  await chmod(path.join(designDir, "screens/locked_screen.html"), 0o000);
  await expect(readDesignFolderData(designDir)).rejects.toThrow("Could not read screens/locked_screen.html");
  expect(await readDesignFolderData(designDir, { listUnreadableScreens: true })).toEqual({
    pages: [],
    screens: [{ path: "screens/locked_screen.html", page: "", metadata: { name: "Locked screen", size: {}, diagnostics: [] } }],
  });
});

test("leaves out a screen that is removed after the folder is listed", async ({ designDir }) => {
  await write(designDir, "screens/kept.html", "<title>Kept</title>");
  await write(designDir, "screens/removed.html", "<title>Removed</title>");
  listing.afterList = () => rm(path.join(designDir, "screens/removed.html"));
  const kept = [{ path: "screens/kept.html", page: "", metadata: { name: "Kept", size: {}, diagnostics: [] } }];

  expect(await readDesignFolderData(designDir)).toEqual({ pages: [], screens: kept });
  await write(designDir, "screens/removed.html", "<title>Removed</title>");
  expect(await readDesignFolderData(designDir, { listUnreadableScreens: true })).toEqual({ pages: [], screens: kept });
});
