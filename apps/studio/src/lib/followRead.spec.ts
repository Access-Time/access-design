import { afterEach, expect, test, vi } from "vitest";
import { changeFeed, deferred } from "../test/async";
import { followRead, type FollowedRead, type FollowedReadOptions } from "./followRead";

afterEach(() => vi.useRealTimers());

const settle = async () => { await Promise.resolve(); await Promise.resolve(); };

/** Follows reads from `load` and logs each result. `loaded` and `failed` return the paths in `next` when it is set. */
function follow(load: () => Promise<string>, options: Partial<FollowedReadOptions<string>> = {}) {
  const changes = changeFeed(), log: string[] = [];
  const next: { paths?: string[] } = {};
  const read = followRead(changes.feed, {
    watch: ["screens/a.html"],
    load,
    loaded: (value) => { log.push(`loaded ${value}`); return next.paths; },
    failed: (error) => { log.push(`failed ${String(error)}`); return next.paths; },
    ...options,
  });
  return { changes, log, next, read };
}

test("reads at once, then again only after changes that affect the watched paths", async () => {
  const load = vi.fn().mockResolvedValueOnce("one").mockResolvedValueOnce("two").mockResolvedValueOnce("three");
  const { changes, log, next, read } = follow(load);
  await settle();
  expect(log).toEqual(["loaded one"]);
  changes.emit(["assets/other.css"]);
  changes.emit(["screens/b.html"]);
  expect(load).toHaveBeenCalledTimes(1);

  // A changed folder affects the paths inside it.
  next.paths = ["screens/a.html", "shared/theme.css"];
  changes.emit(["screens"]); await settle();
  expect(log).toEqual(["loaded one", "loaded two"]);
  // The read reported new paths, so they are watched now.
  next.paths = undefined;
  changes.emit(["shared/theme.css"]); await settle();
  expect(log).toEqual(["loaded one", "loaded two", "loaded three"]);
  read.stop();
});

test("an unknown change reads again at once", async () => {
  const load = vi.fn().mockResolvedValue("value");
  const { changes, read } = follow(load);
  await settle();
  changes.emit("all"); await settle();
  expect(load).toHaveBeenCalledTimes(2);
  read.stop();
});

test("changes during a read are merged and checked against the paths that the read reports", async () => {
  const first = deferred<string>(), second = deferred<string>();
  const load = vi.fn().mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise).mockResolvedValue("last");
  const { changes, log, next, read } = follow(load);

  // `new.css` is not watched yet, but the read reports it, so its change counts.
  changes.emit(["shared/new.css"]);
  changes.emit(["assets/unrelated.css"]);
  expect(load).toHaveBeenCalledTimes(1);
  next.paths = ["screens/a.html", "shared/new.css"];
  first.resolve("one"); await settle();
  expect(load).toHaveBeenCalledTimes(2);

  // Unrelated changes only do not start one more read.
  changes.emit(["assets/unrelated.css"]);
  second.resolve("two"); await settle();
  expect(load).toHaveBeenCalledTimes(2);
  expect(log).toEqual(["loaded one", "loaded two"]);
  read.stop();
});

test("an unknown change during a read starts one more read after it, also after a failure", async () => {
  const pending = deferred<string>();
  const load = vi.fn().mockReturnValueOnce(pending.promise).mockResolvedValue("value");
  const { changes, log, read } = follow(load);
  changes.emit(["assets/unrelated.css"]);
  changes.emit("all");
  changes.emit(["assets/another.css"]);
  expect(load).toHaveBeenCalledTimes(1);
  pending.reject("offline"); await settle();
  expect(load).toHaveBeenCalledTimes(2);
  await settle();
  expect(log).toEqual(["failed offline", "loaded value"]);
  read.stop();
});

test("a failed read can report paths to watch, and a change to one of them reads again", async () => {
  const load = vi.fn().mockRejectedValueOnce("broken").mockResolvedValue("fixed");
  const { changes, log, next, read } = follow(load);
  next.paths = ["screens/a.html", "shared/new.css"];
  await settle();
  next.paths = undefined;
  changes.emit(["shared/new.css"]); await settle();
  expect(log).toEqual(["failed broken", "loaded fixed"]);
  read.stop();
});

test("a failed read keeps the watched paths when it reports none", async () => {
  const load = vi.fn().mockRejectedValueOnce("broken").mockResolvedValue("fixed");
  const { changes, log, read } = follow(load);
  await settle();
  changes.emit(["shared/new.css"]); await settle();
  expect(log).toEqual(["failed broken"]);
  changes.emit(["screens/a.html"]); await settle();
  expect(log).toEqual(["failed broken", "loaded fixed"]);
  read.stop();
});

test("retry reads again only after a failure, and not while a read runs", async () => {
  const pending = deferred<string>();
  const load = vi.fn().mockResolvedValueOnce("one").mockRejectedValueOnce("offline").mockReturnValueOnce(pending.promise);
  const { changes, log, read } = follow(load);
  await settle();
  read.retry();
  expect(load).toHaveBeenCalledTimes(1);

  changes.emit(["screens/a.html"]); await settle();
  read.retry();
  expect(load).toHaveBeenCalledTimes(3);
  read.retry();
  expect(load).toHaveBeenCalledTimes(3);
  pending.resolve("two"); await settle();
  expect(log).toEqual(["loaded one", "failed offline", "loaded two"]);
  read.stop();
});

test("with a retry delay, a failed read is read again after the delay, or at once on a change", async () => {
  vi.useFakeTimers();
  const load = vi.fn().mockRejectedValueOnce("denied").mockRejectedValueOnce("denied").mockResolvedValue("value");
  const { changes, log, read } = follow(load, { retryAfter: 1000 });
  await vi.advanceTimersByTimeAsync(999);
  expect(load).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(load).toHaveBeenCalledTimes(2);

  // A change before the delay ends reads at once and cancels the timed read.
  changes.emit(["screens/a.html"]);
  await vi.advanceTimersByTimeAsync(5000);
  expect(load).toHaveBeenCalledTimes(3);
  expect(log).toEqual(["failed denied", "failed denied", "loaded value"]);
  read.stop();
});

test("stop ignores the read in progress, cancels a timed read, and unsubscribes", async () => {
  vi.useFakeTimers();
  const pending = deferred<string>();
  const first = follow(vi.fn().mockReturnValue(pending.promise));
  first.changes.emit("all");
  first.read.stop();
  pending.resolve("late"); await settle();
  first.read.retry();
  expect(first.log).toEqual([]);
  expect(first.changes.listeners.size).toBe(0);

  const load = vi.fn().mockRejectedValue("denied");
  const second = follow(load, { retryAfter: 1000 });
  await settle();
  second.read.stop();
  await vi.advanceTimersByTimeAsync(1000);
  second.read.retry();
  expect(load).toHaveBeenCalledTimes(1);
});

test("a stop from inside a callback ends the follow before a merged change reads again", async () => {
  const changes = changeFeed(), pending = deferred<string>();
  const load = vi.fn().mockReturnValue(pending.promise);
  const read: FollowedRead = followRead(changes.feed, { watch: ["screens/a.html"], load, loaded: () => read.stop(), failed: () => undefined });
  changes.emit("all");
  pending.resolve("value"); await settle();
  expect(load).toHaveBeenCalledTimes(1);
});
