import { mkdtemp, mkdir, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "vitest";
import { LocalReferences } from "./localReferences.js";

test("resolves local resources while rejecting missing, mis-cased, malformed, and escaping paths", async ({ onTestFinished }) => {
  const dir = await mkdtemp(path.join(tmpdir(), "references-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const design = path.join(dir, ".design");
  await mkdir(path.join(design, "assets"), { recursive: true });
  await writeFile(path.join(design, "assets/A B.png"), "image");
  await writeFile(path.join(dir, "outside.png"), "private");
  await symlink(path.join(dir, "outside.png"), path.join(design, "assets/link.png"));
  await symlink("A B.png", path.join(design, "assets/mark.png"));
  const references = new LocalReferences(design);
  const resolve = (url: string) => references.resolve(url, "screens/a.html", "<img src>");
  expect(await resolve("../assets/A%20B.png?v=1#icon")).toMatchObject({ ok: true, path: "assets/A B.png" });
  expect(await resolve("../assets/mark.png")).toEqual({
    ok: true,
    path: "assets/mark.png",
    absolutePath: await realpath(path.join(design, "assets/A B.png")),
  });
  for (const url of ["", "#icon", "data:image/png;base64,AA", "https://example.com/a", "//cdn/a"]) expect(await resolve(url)).toBeUndefined();
  for (const [url, code] of [
    ["../assets/a%20b.png", "resource-case-mismatch"], ["missing.png", "missing-resource"],
    ["../assets/%ZZ", "missing-resource"], ["../assets/", "missing-resource"],
    ["../../outside.png", "reference-outside-design-folder"], ["/assets/A.png", "reference-outside-design-folder"],
    ["../assets/link.png", "reference-outside-design-folder"],
  ] as const) expect(await resolve(url), url).toMatchObject({ ok: false, code });
});
