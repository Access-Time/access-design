import { expect, test, vi } from "vitest";
import { loadScreenMetadata } from "../../rendering";
import { createScreenNames } from "./screenNames";
import { changeFeed, deferred } from "../../test/async";
import type { ScreenMetadata } from "@access-design/shared/screenMetadata";
const screen = { path: "screens/a.html", page: "" };
const other = { path: "screens/b.html", page: "" };
const metadata = (name: string): ScreenMetadata => ({ name, size: {}, diagnostics: [] });
vi.mock("../../rendering", () => ({ loadScreenMetadata: vi.fn() }));
const settle = async () => { await Promise.resolve(); await Promise.resolve(); };

test("reads each screen's name, rereads it on its changes, keeps names on failure, and forgets removed screens", async () => {
  const publish = vi.fn(), changes = changeFeed();
  const load = vi.fn((path: string) => Promise.resolve(metadata(path === screen.path ? "A" : "B")));
  const names = createScreenNames(publish, load);
  const stop = names.subscribe(changes.feed);
  names.update([screen, other]); await settle();
  expect(publish).toHaveBeenLastCalledWith(new Map([[screen.path, "A"], [other.path, "B"]]));

  // An unchanged name is not published again.
  changes.emit([screen.path]); await settle();
  expect(load).toHaveBeenCalledTimes(3);
  expect(publish).toHaveBeenCalledTimes(2);
  load.mockRejectedValueOnce(new Error("offline"));
  changes.emit([screen.path]); await settle();
  expect(publish).toHaveBeenCalledTimes(2);

  names.update([other]);
  expect(publish).toHaveBeenLastCalledWith(new Map([[other.path, "B"]]));
  stop();
  expect(changes.listeners.size).toBe(0);
});

test("ignores reads from before a cleanup and reads again on the next subscription", async () => {
  const pending = deferred<ScreenMetadata>(), publish = vi.fn(), changes = changeFeed();
  const load = vi.fn().mockReturnValue(pending.promise);
  const names = createScreenNames(publish, load);
  names.update([screen]);
  expect(load).not.toHaveBeenCalled();
  const stop = names.subscribe(changes.feed);
  stop(); pending.resolve(metadata("Stale")); await settle();
  expect(publish).not.toHaveBeenCalled();
  load.mockResolvedValue(metadata("Restored"));
  const stopAgain = names.subscribe(changes.feed); await settle();
  expect(publish).toHaveBeenLastCalledWith(new Map([[screen.path, "Restored"]]));
  stopAgain();
});

test("retries a failed read at the next update of the same screen list", async () => {
  const publish = vi.fn(), changes = changeFeed();
  const load = vi.fn().mockRejectedValueOnce(new Error("offline")).mockResolvedValue(metadata("Home"));
  const names = createScreenNames(publish, load);
  const stop = names.subscribe(changes.feed);
  names.update([screen]); await settle();
  expect(publish).not.toHaveBeenCalled();
  names.update([screen]); await settle();
  expect(publish).toHaveBeenLastCalledWith(new Map([[screen.path, "Home"]]));
  // A name that was read is not read again at an update.
  names.update([screen]);
  expect(load).toHaveBeenCalledTimes(2);
  stop();
});

test("a failure of an older read does not cancel a newer read", async () => {
  const old = deferred<ScreenMetadata>(), newer = deferred<ScreenMetadata>();
  const publish = vi.fn(), changes = changeFeed();
  const load = vi.fn().mockReturnValueOnce(old.promise).mockReturnValueOnce(newer.promise);
  const names = createScreenNames(publish, load);
  const stop = names.subscribe(changes.feed);
  names.update([screen]);
  names.update([]);
  names.update([screen]);
  old.reject(new Error("offline")); await settle();
  // The newer read is still running, so an update does not start another one.
  names.update([screen]);
  expect(load).toHaveBeenCalledTimes(2);
  newer.resolve(metadata("Home")); await settle();
  expect(publish).toHaveBeenLastCalledWith(new Map([[screen.path, "Home"]]));
  stop();
});

test("reads at most six names at a time by default", async () => {
  const reads = Array.from({ length: 8 }, () => deferred<ScreenMetadata>());
  vi.mocked(loadScreenMetadata).mockReset();
  reads.forEach((read) => vi.mocked(loadScreenMetadata).mockReturnValueOnce(read.promise));
  const names = createScreenNames(() => {});
  const stop = names.subscribe(changeFeed().feed);
  names.update(Array.from({ length: 8 }, (_, index) => ({ path: `screens/s${index}.html`, page: "" })));
  await vi.waitFor(() => expect(loadScreenMetadata).toHaveBeenCalledTimes(6));
  reads[0]?.resolve(metadata("First"));
  await vi.waitFor(() => expect(loadScreenMetadata).toHaveBeenCalledTimes(7));
  stop();
  for (const read of reads) read.resolve(metadata("Done"));
});
