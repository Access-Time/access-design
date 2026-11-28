import { createServer, type ServerResponse } from "node:http";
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
afterEach(() => vi.restoreAllMocks());

type Subscriber = { response: ServerResponse; closed: Promise<void> };
type StreamReader = ReadableStreamDefaultReader<Uint8Array>;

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

test("greets and broadcasts to multiple clients, preserves revision on reconnect, and closes streams", async ({ onTestFinished }) => {
  const events = startChangeEvents("/design");
  const { url, subscribers: clients, open } = await serveEvents(events, onTestFinished);
  const a = await open(), b = await open();
  const hello = await readChange(a);
  expect(hello).toEqual({ instanceId: expect.any(String), revision: 0 });
  const { instanceId } = hello;
  expect(instanceId).not.toBe("");
  expect(await readChange(b)).toEqual({ instanceId, revision: 0 });
  watcher.changed(["screens/a.html"]);
  for (const reader of [a, b]) expect(await readChange(reader)).toEqual({ instanceId, revision: 1, paths: ["screens/a.html"] });
  const disconnected = clients[0];
  if (!disconnected) throw new Error("Missing first subscriber");
  const write = vi.spyOn(disconnected.response, "write");
  await a.cancel();
  await disconnected.closed;
  watcher.changed(undefined);
  expect(write).not.toHaveBeenCalled();
  expect(await readChange(b)).toEqual({ instanceId, revision: 2, paths: null });
  const c = await open();
  expect(await readChange(c)).toEqual({ instanceId, revision: 2 });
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
  const first = await serveEvents(startChangeEvents("/design"), onTestFinished);
  const second = await serveEvents(startChangeEvents("/design"), onTestFinished);
  const firstHello = await readChange(await first.open());
  const secondHello = await readChange(await second.open());
  expect(firstHello).toEqual({ instanceId: expect.any(String), revision: 0 });
  expect(secondHello).toEqual({ instanceId: expect.any(String), revision: 0 });
  expect(secondHello.instanceId).not.toBe(firstHello.instanceId);
});
