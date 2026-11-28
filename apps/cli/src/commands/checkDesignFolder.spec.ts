import { mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test as base } from "vitest";
import { checkDesignFolder } from "./checkDesignFolder.js";

const test = base.extend<{ directory: string }>({
  directory: async ({}, use) => {
    const directory = await mkdtemp(path.join(tmpdir(), "access-design-folder-check-"));
    try {
      await use(directory);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  },
});

test("accepts an existing directory", async ({ directory }) => {
  expect(await checkDesignFolder(directory)).toBeUndefined();
});

test("reports missing paths with guidance", async ({ directory }) => {
  const missing = path.join(directory, "missing");
  expect(await checkDesignFolder(missing)).toBe(
    `Design folder not found: ${missing}\nCreate the folder yourself, or pass the path of an existing design folder.`,
  );
});

test("reports files instead of accepting them as directories", async ({ directory }) => {
  const file = path.join(directory, "file.html");
  await writeFile(file, "<title>Home</title>");
  expect(await checkDesignFolder(file)).toBe(`The design folder path is not a folder: ${file}`);
});

test("preserves unexpected filesystem errors", async ({ directory }) => {
  const loop = path.join(directory, "loop");
  await symlink("loop", loop);
  await expect(checkDesignFolder(loop)).rejects.toMatchObject({ code: "ELOOP" });
});
