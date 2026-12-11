import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test as base } from "vitest";
import { createEntryDocument } from "./entryDocument.js";
import { EntryDocumentConflictError, writeEntryDocument, writeExportDocument } from "./writeEntryDocument.js";

const test = base.extend<{ designDir: string }>({
  designDir: async ({}, use) => {
    const dir = await mkdtemp(path.join(tmpdir(), "access-design-entry-"));
    try {
      await use(dir);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
});

const generated = (title: string): string =>
  createEntryDocument(`<!doctype html><html><head><title>${title}</title></head><body></body></html>`, { kind: "static", pages: [], screens: [] });

test("writes a new entry document and replaces one that an earlier build wrote", async ({ designDir }) => {
  const target = path.join(designDir, "index.html");
  expect(await writeEntryDocument(designDir, generated("First"))).toBe(target);
  expect(await readFile(target, "utf8")).toContain("<title>First</title>");
  await writeEntryDocument(designDir, generated("Second"));
  expect(await readFile(target, "utf8")).toContain("<title>Second</title>");
  expect(await readdir(designDir)).toEqual(["index.html"]);
});

test("refuses to replace an authored entry document and keeps its bytes", async ({ designDir }) => {
  const target = path.join(designDir, "index.html");
  const authored = Buffer.from("<!doctype html><title>Our home page</title>\r\né");
  await writeFile(target, authored);
  const attempt = writeEntryDocument(designDir, generated("Build"));
  await expect(attempt).rejects.toBeInstanceOf(EntryDocumentConflictError);
  await expect(attempt).rejects.toThrow(`${target} was not written by access-design build`);
  expect(await readFile(target)).toEqual(authored);
  expect(await readdir(designDir)).toEqual(["index.html"]);
});

test("refuses a folder or a link at the entry document path", async ({ designDir }) => {
  const target = path.join(designDir, "index.html");
  await mkdir(target);
  await expect(writeEntryDocument(designDir, generated("Build"))).rejects.toBeInstanceOf(EntryDocumentConflictError);
  await rm(target, { recursive: true });

  // A link to a generated entry document still counts as authored: the build must not write through it.
  const elsewhere = path.join(designDir, "elsewhere.html");
  await writeFile(elsewhere, generated("Elsewhere"));
  await symlink(elsewhere, target);
  await expect(writeEntryDocument(designDir, generated("Build"))).rejects.toBeInstanceOf(EntryDocumentConflictError);
  expect(await readFile(elsewhere, "utf8")).toContain("<title>Elsewhere</title>");
});

test("concurrent exports to the same path publish one complete file", async ({ designDir }) => {
  const output = path.join(designDir, "review.html");
  const sources = ["<p>First export</p>", "<p>Second export</p>"];
  const results = await Promise.allSettled(sources.map((source) => writeExportDocument(output, source)));
  expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
  expect(results.filter((result) => result.status === "rejected"))
    .toEqual([{ status: "rejected", reason: expect.objectContaining({ message: expect.stringContaining("already exists") }) }]);
  expect(await readFile(output, "utf8")).toBe(sources[results.findIndex((result) => result.status === "fulfilled")]);
  expect(await readdir(designDir)).toEqual(["review.html"]);
});

test("reports the output folder when it is missing", async ({ designDir }) => {
  const folder = path.join(designDir, "missing");
  await expect(writeExportDocument(path.join(folder, "review.html"), "<p>Export</p>"))
    .rejects.toThrow(`Export output folder is missing or is not a directory: ${folder}. Choose an existing folder.`);
  expect(await readdir(designDir)).toEqual([]);
});
