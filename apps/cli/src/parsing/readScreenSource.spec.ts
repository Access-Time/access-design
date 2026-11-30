import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { readScreenSource } from "./readScreenSource.js";

test("returns the source with the metadata parsed from it, named by title or file name", async ({ onTestFinished }) => {
  const dir = await mkdtemp(path.join(tmpdir(), "access-design-screen-source-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const titled = '<!doctype html><title>Sign in</title><meta name="access-design-width" content="390"><p>Hi</p>';
  await writeFile(path.join(dir, "a.html"), titled);
  await writeFile(path.join(dir, "reset_password.html"), "<p>No title</p>");

  expect(await readScreenSource(path.join(dir, "a.html"))).toEqual({
    source: titled,
    metadata: { name: "Sign in", size: { width: 390 }, diagnostics: [] },
  });
  expect((await readScreenSource(path.join(dir, "reset_password.html"))).metadata.name).toBe("Reset password");
});
