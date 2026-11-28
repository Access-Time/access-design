import { EventEmitter } from "node:events";
import { afterEach, expect, test, vi } from "vitest";
import { watchDesignFolder } from "./watchDesignFolder.js";

const { watch } = vi.hoisted(() => ({ watch: vi.fn() }));
vi.mock("node:fs", () => ({ watch }));
// Linux uses FolderTreeWatcher. Both watchers give the same events here.
vi.mock("./folderTreeWatcher.js", () => ({ FolderTreeWatcher: function FolderTreeWatcher(root: string) { return watch(root); } }));
afterEach(() => { vi.useRealTimers(); vi.resetAllMocks(); });

function setup() {
  vi.useFakeTimers();
  const watcher = Object.assign(new EventEmitter(), { close: vi.fn() });
  watch.mockReturnValue(watcher);
  const changed = vi.fn(), failed = vi.fn();
  const subscription = watchDesignFolder("/design", changed, failed);
  return { watcher, changed, failed, subscription };
}

test("debounces, sorts, deduplicates, and resets change batches", () => {
  const { watcher, changed, subscription } = setup();
  watcher.emit("change", "rename", "z.html");
  vi.advanceTimersByTime(40);
  watcher.emit("change", "change", "a.html");
  watcher.emit("change", "change", "z.html");
  vi.advanceTimersByTime(49);
  expect(changed).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1);
  expect(changed.mock.calls).toEqual([[["a.html", "z.html"]]]);
  watcher.emit("change", "change", "next.html");
  vi.advanceTimersByTime(50);
  expect(changed).toHaveBeenLastCalledWith(["next.html"]);
  subscription.close();
});

test.each([null, ""])("unknown filename %s invalidates the full batch and close cancels pending delivery", (filename) => {
  const { watcher, changed, subscription } = setup();
  watcher.emit("change", "change", "first.html");
  watcher.emit("change", "rename", filename);
  watcher.emit("change", "change", "last.html");
  vi.advanceTimersByTime(50);
  expect(changed).toHaveBeenCalledWith(undefined);
  watcher.emit("change", "change", "later.html");
  subscription.close();
  vi.runAllTimers();
  expect(changed).toHaveBeenCalledTimes(1);
  expect(watcher.close).toHaveBeenCalledOnce();
});

test("reports startup and runtime watcher errors", () => {
  const { watcher, failed, subscription } = setup();
  const error = new Error("watch failed");
  watcher.emit("error", error);
  expect(failed).toHaveBeenCalledWith(error);
  subscription.close();
  watch.mockImplementation(() => { throw "unavailable"; });
  const stopped = watchDesignFolder("/design", vi.fn(), failed);
  expect(failed).toHaveBeenLastCalledWith(expect.objectContaining({ message: "unavailable" }));
  expect(() => stopped.close()).not.toThrow();
});
