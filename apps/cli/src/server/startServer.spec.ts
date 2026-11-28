import { chmod, mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test, vi } from "vitest";
import { startServer } from "./startServer.js";

test("screen API returns matching source and parsed metadata and confines file reads", async ({ onTestFinished }) => {
  const dir = await mkdtemp(path.join(tmpdir(), "access-design-api-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const designDir = path.join(dir, ".design");
  const studioDir = path.join(dir, "studio");
  await mkdir(path.join(designDir, "screens"), { recursive: true });
  await mkdir(studioDir);
  const source = '<title>Mobile</title><meta name="access-design-width" content="390.5"><h1>First version</h1>';
  const file = "screens/100% #?.html";
  await writeFile(path.join(designDir, file), source);
  await writeFile(path.join(dir, "outside.html"), "private");
  await symlink(path.join(dir, "outside.html"), path.join(designDir, "screens/linked.html"));
  const server = await startServer({ designDir, studioDir, port: 0 });
  onTestFinished(() => server.close());
  const urlFor = (screen: string): URL => {
    const url = new URL("api/screen", server.url);
    url.searchParams.set("path", screen);
    return url;
  };
  const response = await fetch(urlFor(file));
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toStrictEqual({
    source, metadata: { name: "Mobile", size: { width: 390.5 }, diagnostics: [] },
  });
  await writeFile(path.join(designDir, file), "<title>Updated</title>");
  expect(await (await fetch(urlFor(file))).json()).toStrictEqual({
    source: "<title>Updated</title>", metadata: { name: "Updated", size: {}, diagnostics: [] },
  });
  for (const rejected of ["screens/../../outside.html", "screens/linked.html", "screens/missing.html", "shared/theme.css", "screens/%2e%2e/outside.html"]) {
    expect((await fetch(urlFor(rejected))).status, rejected).toBe(404);
  }
  const head = await fetch(urlFor(file), { method: "HEAD" });
  expect(head.status).toBe(200);
  expect(await head.text()).toBe("");
  expect((await fetch(urlFor(file), { method: "POST", body: "changed" })).status).toBe(405);
  expect(await (await fetch(urlFor(file))).text()).toBe(JSON.stringify({
    source: "<title>Updated</title>", metadata: { name: "Updated", size: {}, diagnostics: [] },
  }));
});

test("static routes preserve bytes and reject escaping links, encoded traversal, invalid paths, and directories", async ({ onTestFinished }) => {
  const dir = await mkdtemp(path.join(tmpdir(), "access-design-static-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const designDir = path.join(dir, "design"), studioDir = path.join(dir, "studio");
  const bytes = Buffer.from([0, 1, 127, 255]);
  await writeFile(path.join(dir, "outside.bin"), "private");
  for (const root of [designDir, studioDir]) {
    await mkdir(path.join(root, "folder"), { recursive: true });
    await writeFile(path.join(root, "asset.bin"), bytes);
    await writeFile(path.join(root, "..x.bin"), bytes);
    await symlink(path.join(dir, "outside.bin"), path.join(root, "escape.bin"));
  }
  const server = await startServer({ designDir, studioDir, port: 0 });
  onTestFinished(() => server.close());
  for (const prefix of ["design/", ""]) {
    const url = `${server.url}${prefix}asset.bin`;
    const response = await fetch(url);
    expect(response.status).toBe(200);
    expect(Buffer.from(await response.arrayBuffer())).toEqual(bytes);
    const dotted = await fetch(`${server.url}${prefix}..x.bin`);
    expect(dotted.status, `${prefix}..x.bin`).toBe(200);
    expect(Buffer.from(await dotted.arrayBuffer())).toEqual(bytes);
    const head = await fetch(url, { method: "HEAD" });
    expect(head.status).toBe(200);
    expect(head.headers.get("content-length")).toBe("4");
    expect(await head.text()).toBe("");
    const absolute = encodeURIComponent(path.join(dir, "outside.bin"));
    for (const file of ["escape.bin", "%2e%2e%2f", "%2e%2e%2foutside.bin", absolute, "%ZZ", "%00", "folder", "missing.bin"]) {
      expect((await fetch(`${server.url}${prefix}${file}`)).status, prefix + file).toBe(404);
    }
  }
});

test("lists and serves screens through a screens link only when the link stays inside the design folder", async ({ onTestFinished }) => {
  const dir = await mkdtemp(path.join(tmpdir(), "access-design-linked-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const designDir = path.join(dir, ".design"), studioDir = path.join(dir, "studio");
  await mkdir(path.join(designDir, "drafts"), { recursive: true });
  await mkdir(path.join(dir, "private"));
  await mkdir(studioDir);
  await writeFile(path.join(designDir, "drafts/home.html"), "<title>Home</title>");
  await writeFile(path.join(dir, "private/secret.html"), "<title>Secret</title>");
  const screens = path.join(designDir, "screens");
  await symlink(path.join(designDir, "drafts"), screens);
  const server = await startServer({ designDir, studioDir, port: 0 });
  onTestFinished(() => server.close());
  const screenStatus = async (screen: string): Promise<number> => {
    const url = new URL("api/screen", server.url);
    url.searchParams.set("path", screen);
    return (await fetch(url)).status;
  };
  const snapshot = async (): Promise<unknown> => (await fetch(new URL("api/design-folder", server.url))).json();

  expect(await snapshot()).toEqual({ pages: [], screens: [{ path: "screens/home.html", page: "" }] });
  expect(await screenStatus("screens/home.html")).toBe(200);

  await rm(screens);
  await symlink(path.join(dir, "private"), screens);
  expect(await snapshot()).toEqual({ pages: [], screens: [] });
  expect(await screenStatus("screens/secret.html")).toBe(404);
});

test.skipIf(process.getuid?.() === 0)("answers an unparsable request URL with 400 and hides unexpected failures behind a generic 500", async ({ onTestFinished }) => {
  const dir = await mkdtemp(path.join(tmpdir(), "access-design-errors-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  const designDir = path.join(dir, ".design"), studioDir = path.join(dir, "studio");
  await mkdir(designDir);
  await mkdir(studioDir);
  const locked = path.join(studioDir, "locked.html");
  await writeFile(locked, "private");
  await chmod(locked, 0o000);
  const stderr = vi.spyOn(console, "error").mockImplementation(() => undefined);
  onTestFinished(() => stderr.mockRestore());
  const server = await startServer({ designDir, studioDir, port: 0 });
  onTestFinished(() => server.close());

  const malformed = await fetch(`${server.url}/`);
  expect(malformed.status).toBe(400);
  expect(malformed.headers.get("content-type")).toBe("text/plain; charset=utf-8");
  expect(await malformed.text()).toBe("Invalid request URL.");
  expect(stderr).not.toHaveBeenCalled();

  const failed = await fetch(`${server.url}locked.html`);
  expect(failed.status).toBe(500);
  expect(await failed.text()).toBe("Internal error.");
  expect(stderr).toHaveBeenCalledOnce();
  expect(stderr).toHaveBeenCalledWith(expect.stringMatching(/^access-design: could not answer GET \/locked\.html: EACCES/));
});
