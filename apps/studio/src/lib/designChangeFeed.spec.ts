import { afterEach, expect, test, vi } from "vitest";
import type { EntryDocumentData } from "@access-design/shared/entryDocument";
import { createDesignChangeFeed } from "./designChangeFeed";

class Events {
  static latest: Events;
  onmessage?: (event: { data: unknown }) => void;
  close = vi.fn();
  constructor(public url: string) { Events.latest = this; }
  send(data: unknown) { this.onmessage?.({ data }); }
}
afterEach(() => vi.unstubAllGlobals());

const screen = (name: string) => ({ path: "screens/a.html", page: "", metadata: { name, size: {}, diagnostics: [] } });
const folder = (name: string) => ({ pages: [], screens: [screen(name)] });
const message = (instanceId: string, revision: number, name: string, paths?: unknown): string =>
  JSON.stringify({ instanceId, revision, ...folder(name), ...(paths === undefined ? {} : { paths }) });

function openFeed(start: EntryDocumentData = { ...folder("Start"), live: { instanceId: "a", revision: 5 } }) {
  vi.stubGlobal("EventSource", Events);
  const stream = createDesignChangeFeed(start);
  const seen: unknown[] = [];
  const unsubscribe = stream.feed.subscribe((changes) => seen.push([changes, stream.feed.versionOf("screens/a.html"), stream.feed.data().screens[0]?.metadata.name]));
  const stop = stream.connect();
  return { events: Events.latest, stream, seen, unsubscribe, stop };
}

test("starts from the entry document data, then takes the data of each new revision before notifying", () => {
  const { events, stream, seen, unsubscribe, stop } = openFeed();
  expect(events.url).toBe("api/events");
  expect(stream.feed.data()).toEqual(folder("Start"));
  for (const data of [null, "{", "{}", '{"revision":6}', JSON.stringify({ instanceId: "a", revision: 6, pages: [], screens: [{ path: "screens/a.html", page: "" }] })]) {
    events.send(data);
  }
  // The greeting at the revision of the entry document changes nothing.
  events.send(message("a", 5, "Start"));
  expect(seen).toEqual([]);
  events.send(message("a", 6, "Renamed", ["screens/a.html"]));
  events.send(message("a", 8, "Skipped", ["assets/a.css"]));
  events.send(message("a", 9, "Malformed", [12]));
  events.send(message("a", 1, "Older"));
  expect(seen).toEqual([
    [["screens/a.html"], 1, "Renamed"],
    ["all", 2, "Skipped"],
    ["all", 3, "Malformed"],
    ["all", 4, "Older"],
  ]);
  unsubscribe(); events.send(message("a", 2, "Unseen"));
  expect(seen).toHaveLength(4);
  expect(stream.feed.data()).toEqual(folder("Unseen"));
  stop(); expect(events.close).toHaveBeenCalledOnce();
});

test("reads everything after changes before the stream opened, or after a restart, and not after a reconnect to the same process", () => {
  const { events, seen } = openFeed();
  // The folder changed between the entry document and the first message.
  events.send(message("a", 6, "Changed"));
  expect(seen).toEqual([["all", 1, "Changed"]]);
  // EventSource reconnects in place, so the same feed gets the greeting of the next connection.
  events.send(message("a", 6, "Changed"));
  events.send(message("second", 6, "Restarted"));
  // The new process's revisions now count: the next one is in order.
  events.send(message("second", 7, "Next", ["screens/a.html"]));
  expect(seen).toEqual([["all", 1, "Changed"], ["all", 2, "Restarted"], [["screens/a.html"], 3, "Next"]]);
});

test("never opens the event stream for a built entry document", () => {
  const events = vi.fn();
  vi.stubGlobal("EventSource", events);
  const stream = createDesignChangeFeed(folder("Built"));
  const stop = stream.connect();
  expect(events).not.toHaveBeenCalled();
  expect(stream.feed.data()).toEqual(folder("Built"));
  stop();
});

test("gives the read error of the entry document, and of each later message", () => {
  const { events, stream } = openFeed({ pages: [], screens: [], live: { instanceId: "a", revision: 0, readError: "denied" } });
  expect(stream.feed.readError()).toBe("denied");
  events.send(JSON.stringify({ instanceId: "a", revision: 1, ...folder("Readable"), paths: null }));
  expect(stream.feed.readError()).toBeUndefined();
  events.send(JSON.stringify({ instanceId: "b", revision: 0, pages: [], screens: [], readError: "denied again" }));
  expect(stream.feed.readError()).toBe("denied again");
});
