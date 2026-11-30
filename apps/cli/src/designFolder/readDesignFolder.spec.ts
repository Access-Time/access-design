import { mkdtemp, mkdir, readdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, vi } from "vitest";
import { isMissingPath, locateScreensFolder, readDesignFolder } from "./readDesignFolder.js";

vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return { ...actual, readdir: vi.fn(actual.readdir) };
});

test("discovers sorted nested pages and HTML files, including empty pages but excluding symlinks", async ({ onTestFinished }) => {
  const dir = await mkdtemp(path.join(tmpdir(), "access-design-folder-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  expect(await readDesignFolder(dir)).toEqual({ pages: [], screens: [] });
  await mkdir(path.join(dir, "screens/z/empty"), { recursive: true });
  await mkdir(path.join(dir, "screens/a"));
  for (const file of ["z/Z.HTML", "a/b.html", "root.html", "ignore.txt"]) await writeFile(path.join(dir, "screens", file), "");
  await symlink(path.join(dir, "screens/root.html"), path.join(dir, "screens/link.html"));
  expect(await readDesignFolder(dir)).toEqual({ pages: [{ path: "a" }, { path: "z" }, { path: "z/empty" }], screens: [
    { path: "screens/a/b.html", page: "a" }, { path: "screens/root.html", page: "" }, { path: "screens/z/Z.HTML", page: "z" },
  ] });
});

test("recognizes only missing-path filesystem errors", () => {
  for (const code of ["ENOENT", "ENOTDIR"]) expect(isMissingPath(Object.assign(new Error(), { code }))).toBe(true);
  for (const error of [Object.assign(new Error(), { code: "EACCES" }), new Error(), { code: "ENOENT" }, null]) expect(isMissingPath(error)).toBe(false);
});

test("propagates unexpected directory-read errors", async ({ onTestFinished }) => {
  const dir = await mkdtemp(path.join(tmpdir(), "access-design-folder-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  await mkdir(path.join(dir, "screens"));
  const denied = Object.assign(new Error("Permission denied"), { code: "EACCES" });
  vi.mocked(readdir).mockRejectedValueOnce(denied);
  await expect(readDesignFolder(dir)).rejects.toBe(denied);
});

test("follows a screens link that resolves inside the design folder", async ({ onTestFinished }) => {
  const dir = await mkdtemp(path.join(tmpdir(), "access-design-folder-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const design = path.join(dir, ".design");
  await mkdir(path.join(design, "drafts/sign-in"), { recursive: true });
  await writeFile(path.join(design, "drafts/sign-in/mobile.html"), "");
  await symlink(path.join(design, "drafts"), path.join(design, "screens"));
  expect(await locateScreensFolder(design)).toEqual({ status: "found", dir: path.join(design, "screens") });
  expect(await readDesignFolder(design)).toEqual({
    pages: [{ path: "sign-in" }], screens: [{ path: "screens/sign-in/mobile.html", page: "sign-in" }],
  });
});

test("lists no screens when the screens link resolves outside the design folder", async ({ onTestFinished }) => {
  const dir = await mkdtemp(path.join(tmpdir(), "access-design-folder-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const design = path.join(dir, ".design");
  await mkdir(design);
  await mkdir(path.join(dir, "private/page"), { recursive: true });
  await writeFile(path.join(dir, "private/page/secret.html"), "");
  await symlink(path.join(dir, "private"), path.join(design, "screens"));
  expect(await locateScreensFolder(design)).toEqual({ status: "outside-design-folder" });
  expect(await readDesignFolder(design)).toEqual({ pages: [], screens: [] });
});

test("lists no screens when the screens link names the design folder itself", async ({ onTestFinished }) => {
  const dir = await mkdtemp(path.join(tmpdir(), "access-design-folder-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const design = path.join(dir, ".design");
  await mkdir(path.join(design, "page"), { recursive: true });
  // A built entry document is outside screens/, so it must never become a screen.
  await writeFile(path.join(design, "index.html"), "");
  await writeFile(path.join(design, "page/home.html"), "");
  await symlink(design, path.join(design, "screens"));
  expect(await locateScreensFolder(design)).toEqual({ status: "design-folder" });
  expect(await readDesignFolder(design)).toEqual({ pages: [], screens: [] });
});

test("locates missing, dangling, and file screens paths", async ({ onTestFinished }) => {
  const dir = await mkdtemp(path.join(tmpdir(), "access-design-folder-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const screens = path.join(dir, "screens");
  expect(await locateScreensFolder(dir)).toEqual({ status: "missing" });
  await symlink(path.join(dir, "gone"), screens);
  expect(await locateScreensFolder(dir)).toEqual({ status: "missing" });
  await rm(screens);
  await writeFile(screens, "not a folder");
  expect(await locateScreensFolder(dir)).toEqual({ status: "not-a-folder" });
  expect(await readDesignFolder(dir)).toEqual({ pages: [], screens: [] });
});
