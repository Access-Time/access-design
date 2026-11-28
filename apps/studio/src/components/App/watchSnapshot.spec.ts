import { afterEach, expect, test, vi } from "vitest";
import { watchSnapshot } from "./watchSnapshot";
import { changeFeed } from "../../test/async";

afterEach(() => vi.useRealTimers());
const snapshot = { pages: [], screens: [] };

test("reads the snapshot again only after changes below screens/", async () => {
  const changes = changeFeed(), dispatch = vi.fn();
  const load = vi.fn().mockResolvedValue(snapshot);
  const stop = watchSnapshot(changes.feed, dispatch, load);
  await Promise.resolve();
  changes.emit(["assets/logo.svg"]);
  changes.emit(["screensaver.html"]);
  expect(load).toHaveBeenCalledTimes(1);
  changes.emit(["screens/a.html"]); await Promise.resolve();
  expect(load).toHaveBeenCalledTimes(2);
  expect(dispatch.mock.calls).toEqual([[{ type: "snapshotLoaded", snapshot }], [{ type: "snapshotLoaded", snapshot }]]);
  stop();
  expect(changes.listeners.size).toBe(0);
});

test("retries failed reads after one second without file events and cancels retries on cleanup", async () => {
  vi.useFakeTimers();
  const changes = changeFeed(), dispatch = vi.fn();
  const load = vi.fn().mockRejectedValueOnce("denied").mockResolvedValue(snapshot);
  const stop = watchSnapshot(changes.feed, dispatch, load);
  await Promise.resolve();
  expect(dispatch).toHaveBeenCalledWith({ type: "snapshotFailed", message: "denied" });
  await vi.advanceTimersByTimeAsync(999);
  expect(load).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(dispatch).toHaveBeenLastCalledWith({ type: "snapshotLoaded", snapshot });
  load.mockRejectedValue(new Error("again"));
  changes.emit("all");
  await Promise.resolve();
  expect(dispatch).toHaveBeenLastCalledWith({ type: "snapshotFailed", message: "again" });
  stop();
  await vi.advanceTimersByTimeAsync(1000);
  expect(load).toHaveBeenCalledTimes(3);
});
