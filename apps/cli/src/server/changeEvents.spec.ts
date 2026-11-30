import { chmod, mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { createServer, type ServerResponse } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, expect, test, vi } from "vitest";
import { startChangeEvents, type ChangeEvents } from "./changeEvents.js";
import type { ChangedPaths } from "../designFolder/watchDesignFolder.js";

const watcher = vi.hoisted(() => ({ changed: (_paths: ChangedPaths): void => {}, failed: (_error: Error): void => {}, close: vi.fn() }));
vi.mock("../designFolder/watchDesignFolder.js", () => ({
  watchDesignFolder: (_root: string, changed: typeof watcher.changed, failed: typeof watcher.failed) => {
    watcher.changed = changed; watcher.failed = failed;
    return { close: watcher.close };
  },
}));
/** Counts the reads of the folder data. While `held` is set, a read waits for it. */
const reads = vi.hoisted(() => ({ count: 0, held: undefined as Promise<void> | undefined }));
vi.mock("../designFolder/readDesignFolderData.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../designFolder/readDesignFolderData.js")>();
  return {
    ...actual,
    readDesignFolderData: async (...args: Parameters<typeof actual.readDesignFolderData>) => {
      reads.count += 1;
      await reads.held;
      return actual.readDesignFolderData(...args);
    },
  };
});
afterEach(() => {
  vi.restoreAllMocks();
  reads.held = undefined;
});

type Subscriber = { response: ServerResponse; closed: Promise<void> };
type StreamReader = ReadableStreamDefaultReader<Uint8Array>;

async function designFolder(onTestFinished: (cleanup: () => Promise<void>) => void, files: Record<string, string>): Promise<string> {
  const dir = await mkdtemp(path.join(tmpdir(), "access-design-events-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  for (const [file, text] of Object.entries(files)) await write(dir, file, text);
  return dir;
}

async function write(dir: string, file: string, text: string): Promise<void> {
  await mkdir(path.dirname(path.join(dir, file)), { recursive: true });
  await writeFile(path.join(dir, file), text);
}

const screen = (file: string, page: string, name: string) => ({ path: file, page, name });

/** Serves `events` on a local port, as the CLI server does. */
async function serveEvents(events: ChangeEvents, onTestFinished: (cleanup: () => Promise<void>) => void) {
  const subscribers: Subscriber[] = [];
  const server = createServer((request, response) => {
    subscribers.push({ response, closed: new Promise<void>((resolve) => request.once("close", resolve)) });
    events.subscribe(request, response);
  });
  onTestFinished(() => { events.close(); server.closeAllConnections(); return new Promise<void>((resolve) => server.close(() => resolve())); });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("No server address");
  const url = `http://127.0.0.1:${address.port}`;
  const open = async (): Promise<StreamReader> => {
    const response = await fetch(url);
    if (!response.body) throw new Error("Missing event stream");
    return response.body.getReader();
  };
  return { url, subscribers, open };
}

const pending = new WeakMap<StreamReader, string>();

/** Reads the next complete SSE message as its raw text. */
async function readMessage(reader: StreamReader): Promise<string> {
  let text = pending.get(reader) ?? "";
  while (!text.includes("\n\n")) {
    const chunk = await reader.read();
    if (chunk.done) throw new Error("Event stream ended before a complete message");
    text += new TextDecoder().decode(chunk.value);
  }
  const end = text.indexOf("\n\n") + 2;
  pending.set(reader, text.slice(end));
  return text.slice(0, end);
}

/** Reads the next message and checks that it is one `data:` line with a JSON object. */
async function readChange(reader: StreamReader): Promise<Record<string, unknown>> {
  const text = await readMessage(reader);
  const match = /^data: (.*)\n\n$/.exec(text);
  const parsed: unknown = match?.[1] === undefined ? undefined : JSON.parse(match[1]);
  if (typeof parsed !== "object" || parsed === null) throw new Error(`Unexpected event stream message: ${text}`);
  return { ...parsed };
}

test("greets with the current data, broadcasts each change with new data, and closes streams", async ({ onTestFinished }) => {
  const dir = await designFolder(onTestFinished, { "screens/a.html": "<title>First</title>" });
  const events = await startChangeEvents(dir);
  const { instanceId } = events.current();
  expect(events.current()).toEqual({ instanceId: expect.any(String), revision: 0, pages: [], screens: [screen("screens/a.html", "", "First")] });
  expect(instanceId).not.toBe("");
  const { url, subscribers: clients, open } = await serveEvents(events, onTestFinished);
  const a = await open(), b = await open();
  for (const reader of [a, b]) expect(await readChange(reader)).toEqual(events.current());

  await write(dir, "screens/booking/b.html", "<title>Second</title>");
  watcher.changed(["screens/booking/b.html"]);
  const second = { instanceId, revision: 1, pages: [{ path: "booking" }], screens: [screen("screens/a.html", "", "First"), screen("screens/booking/b.html", "booking", "Second")] };
  for (const reader of [a, b]) expect(await readChange(reader)).toEqual({ ...second, paths: ["screens/booking/b.html"] });
  expect(events.current()).toEqual(second);

  const disconnected = clients[0];
  if (!disconnected) throw new Error("Missing first subscriber");
  const sent = vi.spyOn(disconnected.response, "write");
  await a.cancel();
  await disconnected.closed;
  watcher.changed(undefined);
  expect(await readChange(b)).toEqual({ ...second, revision: 2, paths: null });
  expect(sent).not.toHaveBeenCalled();
  const c = await open();
  expect(await readChange(c)).toEqual({ ...second, revision: 2 });
  const head = await fetch(url, { method: "HEAD" });
  expect(head.status).toBe(200);
  expect(await head.text()).toBe("");
  vi.spyOn(console, "error").mockImplementation(() => {});
  watcher.failed(new Error("offline"));
  expect(console.error).toHaveBeenCalledWith("access-design: live updates stopped: offline");
  events.close();
  expect((await b.read()).done).toBe(true);
  expect((await c.read()).done).toBe(true);
  expect(watcher.close).toHaveBeenCalled();
});

test("gives each instance its own ID, so a restarted process can be told apart", async ({ onTestFinished }) => {
  const dir = await designFolder(onTestFinished, {});
  const first = await startChangeEvents(dir), second = await startChangeEvents(dir);
  onTestFinished(async () => { first.close(); second.close(); });
  expect(second.current().instanceId).not.toBe(first.current().instanceId);
});

test.skipIf(process.getuid?.() === 0)(
  "keeps the last data while the folder cannot be read, reads again every second, and then sends every missed path",
  async ({ onTestFinished }) => {
    const dir = await designFolder(onTestFinished, { "screens/booking/a.html": "<title>A</title>" });
    const events = await startChangeEvents(dir);
    const { open } = await serveEvents(events, onTestFinished);
    const reader = await open();
    const before = await readChange(reader);
    const stderr = vi.spyOn(console, "error").mockImplementation(() => {});

    await chmod(path.join(dir, "screens/booking"), 0o000);
    onTestFinished(() => chmod(path.join(dir, "screens/booking"), 0o755));
    watcher.changed(["screens/booking"]);
    expect(await readChange(reader)).toEqual({ ...before, revision: 1, paths: ["screens/booking"] });
    await write(dir, "screens/b.html", "<title>B</title>");
    watcher.changed(["screens/b.html"]);
    expect(await readChange(reader)).toEqual({ ...before, revision: 2, paths: ["screens/b.html"] });
    // A second failed read, a second later, is not reported again.
    await new Promise((resolve) => setTimeout(resolve, 1_200));
    expect(stderr).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^access-design: could not read the design folder: .*EACCES/));
    expect(events.current()).toEqual({ ...before, revision: 2 });

    // Restoring access gives no file event. The next timed read finds it.
    await chmod(path.join(dir, "screens/booking"), 0o755);
    const after = await readChange(reader);
    expect(after).toMatchObject({ revision: 3, paths: ["screens/booking", "screens/b.html"] });
    expect(after.screens).toEqual([screen("screens/b.html", "", "B"), screen("screens/booking/a.html", "booking", "A")]);
  },
  10_000,
);

test("reads the data again for a page folder whose name looks like a resource file", async ({ onTestFinished }) => {
  const dir = await designFolder(onTestFinished, { "screens/a.html": "<title>A</title>" });
  const events = await startChangeEvents(dir);
  const { open } = await serveEvents(events, onTestFinished);
  const reader = await open();
  const start = await readChange(reader);

  // An empty page folder named like a file.
  await mkdir(path.join(dir, "screens/Next.js"));
  watcher.changed(["screens/Next.js"]);
  const created = { ...start, revision: 1, pages: [{ path: "Next.js" }] };
  expect(await readChange(reader)).toEqual({ ...created, paths: ["screens/Next.js"] });

  // A path that no longer exists may have been such a folder, so it is read again too.
  const readsBefore = reads.count;
  watcher.changed(["screens/app.json"]);
  expect(await readChange(reader)).toEqual({ ...created, revision: 2, paths: ["screens/app.json"] });
  expect(reads.count).toBe(readsBefore + 1);
});

test("sends a resource change at once with the current data, without reading the screens again", async ({ onTestFinished }) => {
  const dir = await designFolder(onTestFinished, {
    "screens/a.html": "<title>A</title>",
    "screens/booking/hero.png": "",
    "styles/site.css": "",
  });
  const events = await startChangeEvents(dir);
  const { open } = await serveEvents(events, onTestFinished);
  const reader = await open();
  const start = await readChange(reader);
  const readsBefore = reads.count;

  // A screen change starts a read that does not end yet.
  let release = (): void => {};
  reads.held = new Promise((resolve) => { release = resolve; });
  await write(dir, "screens/a.html", "<title>Changed</title>");
  watcher.changed(["screens/a.html"]);
  await vi.waitFor(() => expect(reads.count).toBe(readsBefore + 1));

  // Stylesheets and images cannot change pages, screens, or screen names, even inside screens/.
  watcher.changed(["screens/booking/hero.png", "styles/site.css"]);
  expect(await readChange(reader)).toEqual({ ...start, revision: 1, paths: ["screens/booking/hero.png", "styles/site.css"] });
  release();
  expect(await readChange(reader)).toEqual({
    ...start,
    revision: 2,
    screens: [screen("screens/a.html", "", "Changed")],
    paths: ["screens/a.html"],
  });
  expect(reads.count).toBe(readsBefore + 1);
});

test.skipIf(process.getuid?.() === 0)(
  "reports a first read that fails in the data, then clears the error when a read succeeds",
  async ({ onTestFinished }) => {
    const dir = await designFolder(onTestFinished, { "screens/a.html": "<title>A</title>" });
    await chmod(path.join(dir, "screens"), 0o000);
    onTestFinished(() => chmod(path.join(dir, "screens"), 0o755));
    vi.spyOn(console, "error").mockImplementation(() => {});
    const events = await startChangeEvents(dir);
    const failed = events.current();
    expect(failed).toEqual({
      instanceId: expect.any(String),
      revision: 0,
      pages: [],
      screens: [],
      readError: expect.stringMatching(/^Could not read the design folder: .*EACCES/),
    });
    const { open } = await serveEvents(events, onTestFinished);
    const reader = await open();
    expect(await readChange(reader)).toEqual(failed);

    // Restoring access gives no file event. The next timed read finds it.
    await chmod(path.join(dir, "screens"), 0o755);
    const recovered = { instanceId: failed.instanceId, revision: 1, pages: [], screens: [screen("screens/a.html", "", "A")] };
    expect(await readChange(reader)).toEqual({ ...recovered, paths: null });
    expect(events.current()).toEqual(recovered);
  },
  10_000,
);

test.skipIf(process.getuid?.() === 0)(
  "sends an edit at once with the last data while another folder cannot be read, and sends it once",
  async ({ onTestFinished }) => {
    const dir = await designFolder(onTestFinished, {
      "screens/booking/a.html": "<title>A</title>",
      "screens/library/b.html": "<title>B</title>",
    });
    const events = await startChangeEvents(dir);
    const { open } = await serveEvents(events, onTestFinished);
    const reader = await open();
    const before = await readChange(reader);
    const stderr = vi.spyOn(console, "error").mockImplementation(() => {});

    await chmod(path.join(dir, "screens/booking"), 0o000);
    onTestFinished(() => chmod(path.join(dir, "screens/booking"), 0o755));
    await write(dir, "screens/library/b.html", "<title>Changed</title>");
    watcher.changed(["screens/library/b.html"]);
    // The read fails, so the last data goes with the changed path, and the frame reloads.
    expect(await readChange(reader)).toEqual({ ...before, revision: 1, paths: ["screens/library/b.html"] });
    expect(stderr).toHaveBeenCalledExactlyOnceWith(expect.stringMatching(/^access-design: could not read the design folder: .*EACCES/));

    // The timed reads that fail again send nothing.
    await new Promise((resolve) => setTimeout(resolve, 1_200));
    // A second save of the same file is sent again, but the next data names it once.
    watcher.changed(["screens/library/b.html"]);
    expect(await readChange(reader)).toEqual({ ...before, revision: 2, paths: ["screens/library/b.html"] });
    await chmod(path.join(dir, "screens/booking"), 0o755);
    expect(await readChange(reader)).toEqual({
      ...before,
      revision: 3,
      screens: [screen("screens/booking/a.html", "booking", "A"), screen("screens/library/b.html", "library", "Changed")],
      paths: ["screens/library/b.html"],
    });
  },
  10_000,
);

test.skipIf(process.getuid?.() === 0)(
  "sends an unknown change at once with the last data while the folder cannot be read",
  async ({ onTestFinished }) => {
    const dir = await designFolder(onTestFinished, { "screens/booking/a.html": "<title>A</title>" });
    const events = await startChangeEvents(dir);
    const { open } = await serveEvents(events, onTestFinished);
    const reader = await open();
    const before = await readChange(reader);
    vi.spyOn(console, "error").mockImplementation(() => {});

    await chmod(path.join(dir, "screens/booking"), 0o000);
    onTestFinished(() => chmod(path.join(dir, "screens/booking"), 0o755));
    watcher.changed(undefined);
    expect(await readChange(reader)).toEqual({ ...before, revision: 1, paths: null });

    await chmod(path.join(dir, "screens/booking"), 0o755);
    expect(await readChange(reader)).toEqual({ ...before, revision: 2, paths: null });
  },
  10_000,
);

test("treats a change in the folder that a screens link names as a change in screens", async ({ onTestFinished }) => {
  const dir = await designFolder(onTestFinished, {
    "layouts/home.html": "<title>Home</title>",
    "layouts/hero.png": "",
    "drafts/draft.html": "<title>Draft</title>",
  });
  await symlink(path.join(dir, "layouts"), path.join(dir, "screens"));
  const events = await startChangeEvents(dir);
  const { open } = await serveEvents(events, onTestFinished);
  const reader = await open();
  const start = await readChange(reader);
  expect(start.screens).toEqual([screen("screens/home.html", "", "Home")]);

  // Watchers report the real folder. Studio knows the screens by their paths under screens/.
  await write(dir, "layouts/new.html", "<title>New</title>");
  watcher.changed(["layouts/new.html"]);
  const added = { ...start, revision: 1, screens: [screen("screens/home.html", "", "Home"), screen("screens/new.html", "", "New")] };
  expect(await readChange(reader)).toEqual({ ...added, paths: ["layouts/new.html", "screens/new.html"] });

  await write(dir, "layouts/new.html", "<title>Renamed</title>");
  watcher.changed(["layouts/new.html"]);
  const renamed = { ...added, revision: 2, screens: [screen("screens/home.html", "", "Home"), screen("screens/new.html", "", "Renamed")] };
  expect(await readChange(reader)).toEqual({ ...renamed, paths: ["layouts/new.html", "screens/new.html"] });

  // A resource in the linked folder is sent at once without a read.
  const readsBefore = reads.count;
  watcher.changed(["layouts/hero.png"]);
  expect(await readChange(reader)).toEqual({ ...renamed, revision: 3, paths: ["layouts/hero.png", "screens/hero.png"] });
  expect(reads.count).toBe(readsBefore);

  // The link can name another folder later.
  await rm(path.join(dir, "screens"));
  await symlink(path.join(dir, "drafts"), path.join(dir, "screens"));
  watcher.changed(["screens"]);
  const retargeted = { ...renamed, revision: 4, screens: [screen("screens/draft.html", "", "Draft")] };
  expect(await readChange(reader)).toEqual({ ...retargeted, paths: ["screens"] });
  await write(dir, "drafts/draft.html", "<title>Second draft</title>");
  watcher.changed(["drafts/draft.html", "layouts/new.html"]);
  expect(await readChange(reader)).toEqual({
    ...retargeted,
    revision: 5,
    screens: [screen("screens/draft.html", "", "Second draft")],
    paths: ["drafts/draft.html", "screens/draft.html", "layouts/new.html"],
  });
});

test("ignores a screens link that leaves the design folder", async ({ onTestFinished }) => {
  const dir = await designFolder(onTestFinished, { "layouts/home.html": "<title>Home</title>" });
  const outside = await mkdtemp(path.join(tmpdir(), "access-design-outside-"));
  onTestFinished(() => rm(outside, { recursive: true, force: true }));
  await write(outside, "home.html", "<title>Private</title>");
  await symlink(outside, path.join(dir, "screens"));
  const events = await startChangeEvents(dir);
  const { open } = await serveEvents(events, onTestFinished);
  const reader = await open();
  const start = await readChange(reader);
  expect(start.screens).toEqual([]);

  // No folder in the design folder stands for screens/, so nothing is mapped or read again,
  // not even for a path under the outside target, which a watcher does not report anyway.
  const readsBefore = reads.count;
  await write(dir, "layouts/new.html", "<title>New</title>");
  const underTarget = path.relative(dir, path.join(outside, "home.html"));
  watcher.changed(["layouts/new.html", underTarget]);
  expect(await readChange(reader)).toEqual({ ...start, revision: 1, paths: ["layouts/new.html", underTarget] });
  expect(reads.count).toBe(readsBefore);
});

test("maps a path in the linked folder whatever its letter case and Unicode normalization", async ({ onTestFinished }) => {
  // The folder name is stored decomposed: "e" and a combining acute accent.
  const dir = await designFolder(onTestFinished, { "Café/a.html": "<title>A</title>" });
  await symlink(path.join(dir, "Café"), path.join(dir, "screens"));
  const events = await startChangeEvents(dir);
  const { open } = await serveEvents(events, onTestFinished);
  const reader = await open();
  const start = await readChange(reader);
  expect(start.screens).toEqual([screen("screens/a.html", "", "A")]);

  await write(dir, "Café/a.html", "<title>Changed</title>");
  // A watcher can report the folder composed and in other letter case.
  watcher.changed(["CAFÉ/a.html"]);
  expect(await readChange(reader)).toEqual({
    ...start,
    revision: 1,
    screens: [screen("screens/a.html", "", "Changed")],
    paths: ["CAFÉ/a.html", "screens/a.html"],
  });
});

test("maps nothing for a screens link to the design folder itself", async ({ onTestFinished }) => {
  const dir = await designFolder(onTestFinished, { "home.html": "<title>Home</title>" });
  await symlink(dir, path.join(dir, "screens"));
  const events = await startChangeEvents(dir);
  const { open } = await serveEvents(events, onTestFinished);
  const reader = await open();
  const start = await readChange(reader);
  expect(start.screens).toEqual([]);

  const readsBefore = reads.count;
  watcher.changed(["home.html"]);
  expect(await readChange(reader)).toEqual({ ...start, revision: 1, paths: ["home.html"] });
  expect(reads.count).toBe(readsBefore);
});

test("reads the screens again when a link on the way to the screens folder names another folder", async ({ onTestFinished }) => {
  const dir = await designFolder(onTestFinished, { "layouts/home.html": "<title>Home</title>", "drafts/draft.html": "<title>Draft</title>" });
  await symlink(path.join(dir, "layouts"), path.join(dir, "current"));
  await symlink(path.join(dir, "current"), path.join(dir, "screens"));
  const events = await startChangeEvents(dir);
  const { open } = await serveEvents(events, onTestFinished);
  const reader = await open();
  const start = await readChange(reader);
  expect(start.screens).toEqual([screen("screens/home.html", "", "Home")]);

  await rm(path.join(dir, "current"));
  await symlink(path.join(dir, "drafts"), path.join(dir, "current"));
  watcher.changed(["current"]);
  expect(await readChange(reader)).toEqual({ ...start, revision: 1, screens: [screen("screens/draft.html", "", "Draft")], paths: ["current", "screens"] });
});
