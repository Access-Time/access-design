import { chmod, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { FolderTreeWatcher } from "./folderTreeWatcher.js";

// Studio uses this watcher only on Linux. Other systems report folder events
// in other ways. Root can read folders without read permission.
const canRemoveReadAccess = process.getuid?.() !== 0;
const isLinux = process.platform === "linux";
const cleanups: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const cleanup of cleanups.splice(0).reverse()) await cleanup();
});

async function setup(folders: string[] = []) {
  const root = await mkdtemp(path.join(tmpdir(), "access-design-tree-"));
  cleanups.push(() => rm(root, { recursive: true, force: true }));
  for (const folder of folders) await mkdir(path.join(root, folder), { recursive: true });
  const inRoot = (relativePath: string) => path.join(root, relativePath);
  const unreadable = async (folder: string) => {
    await chmod(inRoot(folder), 0o000);
    cleanups.push(() => chmod(inRoot(folder), 0o755));
  };
  const watcher = new FolderTreeWatcher(root);
  cleanups.push(async () => watcher.close());
  const changes: (string | null)[] = [];
  const errors: Error[] = [];
  watcher.on("change", (_event: string, fileName: string | null) => changes.push(fileName));
  watcher.on("error", (error: Error) => errors.push(error));
  /** Writes a file and waits until the watcher reports it. */
  const expectReported = async (relativePath: string) => {
    await writeFile(inRoot(relativePath), "x");
    await vi.waitFor(() => expect(changes).toContain(path.join(relativePath)));
  };
  return { root, inRoot, unreadable, watcher, changes, errors, expectReported };
}

test.runIf(isLinux)("reports changes in nested folders, including folders created after it starts", async () => {
  const { inRoot, changes, errors, expectReported } = await setup(["screens/booking"]);

  await expectReported("screens/booking/choose.html");
  await mkdir(inRoot("screens/library/colors"), { recursive: true });
  await vi.waitFor(() => expect(changes).toContain(path.join("screens/library")));
  await expectReported("screens/library/colors/swatch.html");
  expect(errors).toEqual([]);
});

test.runIf(isLinux)("watches a folder again after it is removed and created again", async () => {
  const { inRoot, errors, expectReported } = await setup(["screens/booking"]);

  await rm(inRoot("screens/booking"), { recursive: true });
  await expectReported("screens/after-removal.html");
  await mkdir(inRoot("screens/booking"));
  await expectReported("screens/booking/again.html");
  expect(errors).toEqual([]);
});

test.runIf(isLinux && canRemoveReadAccess)("keeps watching while a folder cannot be read, then watches it again", async () => {
  const { inRoot, unreadable, changes, errors, expectReported } = await setup(["screens/booking", "screens/library"]);

  await unreadable("screens/booking");
  await expectReported("screens/library/colors.html");
  await chmod(inRoot("screens/booking"), 0o755);
  await vi.waitFor(() => expect(changes).toContain(path.join("screens/booking")));
  await mkdir(inRoot("screens/booking/later"));
  await expectReported("screens/booking/later/confirm.html");
  expect(errors).toEqual([]);
});

test.runIf(isLinux && canRemoveReadAccess)("starts while a subfolder cannot be read and watches it when it can be read", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "access-design-tree-"));
  await mkdir(path.join(root, "screens/locked/inner"), { recursive: true });
  await chmod(path.join(root, "screens/locked"), 0o000);
  const watcher = new FolderTreeWatcher(root);
  const changes: (string | null)[] = [];
  const errors: Error[] = [];
  watcher.on("change", (_event: string, fileName: string | null) => changes.push(fileName));
  watcher.on("error", (error: Error) => errors.push(error));
  try {
    await chmod(path.join(root, "screens/locked"), 0o755);
    await vi.waitFor(() => expect(changes).toContain(path.join("screens/locked")));
    await writeFile(path.join(root, "screens/locked/inner/screen.html"), "x");
    await vi.waitFor(() => expect(changes).toContain(path.join("screens/locked/inner/screen.html")));
    expect(errors).toEqual([]);
  } finally {
    watcher.close();
    await chmod(path.join(root, "screens/locked"), 0o755);
    await rm(root, { recursive: true, force: true });
  }
});

test.runIf(isLinux)("throws when the root folder cannot be watched", async () => {
  const { inRoot } = await setup();

  expect(() => new FolderTreeWatcher(inRoot("missing"))).toThrow(expect.objectContaining({ code: "ENOENT" }));
});

test.runIf(isLinux)("reports nothing after it closes", async () => {
  const { inRoot, watcher, changes, expectReported } = await setup(["screens"]);
  await expectReported("screens/before.html");

  watcher.close();
  changes.length = 0;
  await writeFile(inRoot("screens/after.html"), "x");
  await new Promise((resolve) => setTimeout(resolve, 200));

  expect(changes).toEqual([]);
});
