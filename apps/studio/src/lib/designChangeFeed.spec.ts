import { afterEach, expect, test, vi } from "vitest";
import { createDesignChangeFeed } from "./designChangeFeed";
import { stubStaticDocument } from "../test/staticCanvas";

class Events {
  static latest: Events;
  onmessage?: (event: { data: unknown }) => void;
  close = vi.fn();
  constructor(public url: string) { Events.latest = this; }
  send(data: unknown) { this.onmessage?.({ data }); }
}
afterEach(() => vi.unstubAllGlobals());

const message = (instanceId: string, revision: number, paths?: unknown): string =>
  JSON.stringify(paths === undefined ? { instanceId, revision } : { instanceId, revision, paths });

function openFeed() {
  vi.stubGlobal("EventSource", Events);
  const stream = createDesignChangeFeed(), connected = vi.fn();
  const seen: unknown[] = [];
  const unsubscribe = stream.feed.subscribe((changes) => seen.push([changes, stream.feed.versionOf("screens/a.html")]));
  const stop = stream.connect(connected);
  return { events: Events.latest, connected, seen, unsubscribe, stop };
}

test("connects on the first valid message, versions before notifying, and detects revision gaps", () => {
  const { events, connected, seen, unsubscribe, stop } = openFeed();
  for (const data of [null, "{", "{}", '{"revision":5}', '{"instanceId":"a","revision":"1"}', '{"instanceId":7,"revision":5}']) {
    events.send(data);
  }
  expect(connected).not.toHaveBeenCalled();
  events.send(message("a", 5));
  expect(connected).toHaveBeenCalledExactlyOnceWith(true);
  events.send(message("a", 5));
  expect(seen).toEqual([]);
  events.send(message("a", 6, ["screens/a.html"]));
  events.send(message("a", 8, ["assets/a.css"]));
  events.send(message("a", 9, [12]));
  events.send(message("a", 1));
  expect(seen).toEqual([[["screens/a.html"], 1], ["all", 2], ["all", 3], ["all", 4]]);
  unsubscribe(); events.send(message("a", 2));
  expect(seen).toHaveLength(4);
  stop(); expect(events.close).toHaveBeenCalledOnce();
});

test("reads everything after a restart with an equal revision, and not after a reconnect to the same process", () => {
  const { events, connected, seen } = openFeed();
  events.send(message("first", 0));
  // EventSource reconnects in place, so the same feed gets the hello of the next connection.
  events.send(message("first", 0));
  expect(seen).toEqual([]);
  events.send(message("second", 0));
  expect(seen).toEqual([["all", 1]]);
  // The new process's revisions now count: the next one is in order.
  events.send(message("second", 1, ["screens/a.html"]));
  events.send(message("second", 1));
  expect(seen).toEqual([["all", 1], [["screens/a.html"], 2]]);
  expect(connected).toHaveBeenCalledExactlyOnceWith(true);
});

test("connects at once in a static entry document, without an event stream", () => {
  stubStaticDocument("http://example.test/designs/");
  const events = vi.fn();
  vi.stubGlobal("EventSource", events);
  const stream = createDesignChangeFeed(), connected = vi.fn();
  const stop = stream.connect(connected);
  expect(connected).toHaveBeenCalledExactlyOnceWith(true);
  expect(events).not.toHaveBeenCalled();
  stop();
});
