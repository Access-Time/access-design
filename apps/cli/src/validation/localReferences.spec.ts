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

test("an encoded separator stays inside one name, so it names no file even when the folders exist", async ({ onTestFinished }) => {
  const dir = await mkdtemp(path.join(tmpdir(), "references-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  await mkdir(path.join(dir, "assets/icons"), { recursive: true });
  await writeFile(path.join(dir, "assets/icons/logo.png"), "image");
  const references = new LocalReferences(dir);
  const resolve = (url: string) => references.resolve(url, "screens/a.html", "<img src>");
  expect(await resolve("../assets/icons/logo.png")).toMatchObject({ ok: true, path: "assets/icons/logo.png" });
  for (const url of ["../assets/icons%2Flogo.png", "../assets/icons%2flogo.png", "..%2Fassets/icons/logo.png"]) {
    expect(await resolve(url), url).toEqual({
      ok: false,
      code: "missing-resource",
      message: `The <img src> reference ${JSON.stringify(url)} has an encoded "/" (%2F) inside a name. It does not separate folders, so the reference names no file. Use a plain "/" between folders.`,
    });
  }
  expect(await resolve("../assets/%ZZ.png")).toMatchObject({
    ok: false,
    code: "missing-resource",
    message: 'The <img src> reference "../assets/%ZZ.png" is not a valid percent-encoded path.',
  });
});

test.skipIf(process.platform === "win32")("finds a file whose POSIX name holds a backslash through an encoded backslash", async ({ onTestFinished }) => {
  const dir = await mkdtemp(path.join(tmpdir(), "access-design-backslash-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  await mkdir(path.join(dir, "assets"), { recursive: true });
  await writeFile(path.join(dir, "assets/icons\\logo.png"), "image");
  const references = new LocalReferences(dir);
  expect(await references.resolve("../assets/icons%5Clogo.png", "screens/a.html", "<img src>")).toMatchObject({ ok: true, path: "assets/icons\\logo.png" });
});

test("reads surrounding control characters as the URL parser does", async ({ onTestFinished }) => {
  const dir = await mkdtemp(path.join(tmpdir(), "access-design-controls-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  await writeFile(path.join(dir, "x.png"), "image");
  const references = new LocalReferences(dir);
  const resolve = (url: string) => references.resolve(url, "index.html", "<img src>");
  expect(await resolve("\u0001x.png\u001f")).toMatchObject({ ok: true, path: "x.png" });
  expect(await resolve("\u0001https://cdn.test/x.png")).toBeUndefined();
  expect(await resolve("\u0001/x.png")).toMatchObject({ ok: false });
});
