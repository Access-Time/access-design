import { afterEach, expect, onTestFinished, test, vi } from "vitest";
import { loadScreenSource } from "./loadScreenSource";
const valid = { source: "<p>Screen</p>", metadata: { name: "Screen", size: { width: 320 }, diagnostics: [] } };
afterEach(() => vi.unstubAllGlobals());
function response(data: unknown, ok = true) {
  vi.stubGlobal("window", { location: { href: "http://localhost/" } });
  const fetcher = vi.fn().mockResolvedValue({ ok, json: async () => data });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

test("loads source and validates metadata", async () => {
  const fetcher = response(valid);
  expect(await loadScreenSource("screens/a #.html")).toEqual(valid);
  const url: URL = fetcher.mock.calls[0]?.[0];
  expect(url.searchParams.get("path")).toBe("screens/a #.html");
  expect(fetcher.mock.calls[0]?.[1]).toEqual({ cache: "no-store" });
});

test.each([null, {}, { ...valid, source: 1 }, { ...valid, metadata: null }, { ...valid, metadata: { ...valid.metadata, size: { width: -1 } } }, { ...valid, metadata: { ...valid.metadata, diagnostics: [{ code: "unknown" }] } }])("rejects malformed source data %j", async (data) => {
  response(data);
  await expect(loadScreenSource("a.html")).rejects.toThrow("unexpected screen source");
});

test("tries again after a network error", async () => {
  vi.useFakeTimers();
  onTestFinished(() => { vi.useRealTimers(); });
  const fetcher = response(valid);
  fetcher.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  const loaded = loadScreenSource("a.html");
  await vi.runAllTimersAsync();
  expect(await loaded).toEqual(valid);
  expect(fetcher).toHaveBeenCalledTimes(2);
});

test("reports HTTP errors and empty source", async () => {
  response(valid, false);
  await expect(loadScreenSource("a.html")).rejects.toThrow("Could not load a.html.");
  response({ ...valid, source: " \n" });
  await expect(loadScreenSource("a.html")).rejects.toThrow("a.html is empty");
});
