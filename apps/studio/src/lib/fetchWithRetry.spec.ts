import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { fetchWithRetry } from "./fetchWithRetry";

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const url = "http://localhost/design/shared/theme.css";

test("tries a request again after network errors, with a growing wait", async () => {
  const response = new Response("ok");
  const fetcher = vi.fn().mockRejectedValueOnce(new TypeError("Failed to fetch")).mockRejectedValueOnce(new TypeError("Failed to fetch")).mockResolvedValueOnce(response);
  vi.stubGlobal("fetch", fetcher);
  const result = fetchWithRetry(url, { cache: "no-store" });
  await vi.advanceTimersByTimeAsync(249);
  expect(fetcher).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(1);
  expect(fetcher).toHaveBeenCalledTimes(2);
  await vi.advanceTimersByTimeAsync(750);
  expect(await result).toBe(response);
  expect(fetcher).toHaveBeenCalledTimes(3);
  expect(fetcher).toHaveBeenLastCalledWith(url, { cache: "no-store" });
});

test("rejects with the last network error after three tries again", async () => {
  const last = new TypeError("still failing");
  const fetcher = vi.fn().mockRejectedValueOnce(new TypeError("first")).mockRejectedValueOnce(new TypeError("second")).mockRejectedValueOnce(new TypeError("third")).mockRejectedValueOnce(last);
  vi.stubGlobal("fetch", fetcher);
  const result = expect(fetchWithRetry(url)).rejects.toBe(last);
  await vi.runAllTimersAsync();
  await result;
  expect(fetcher).toHaveBeenCalledTimes(4);
});

test("returns HTTP error responses without trying again", async () => {
  const response = new Response("", { status: 500 });
  const fetcher = vi.fn().mockResolvedValue(response);
  vi.stubGlobal("fetch", fetcher);
  expect(await fetchWithRetry(url)).toBe(response);
  expect(fetcher).toHaveBeenCalledTimes(1);
});

test("does not try an aborted request again", async () => {
  const controller = new AbortController();
  controller.abort();
  const aborted = new DOMException("The operation was aborted.", "AbortError");
  const fetcher = vi.fn().mockRejectedValue(aborted);
  vi.stubGlobal("fetch", fetcher);
  await expect(fetchWithRetry(url, { signal: controller.signal })).rejects.toBe(aborted);
  expect(fetcher).toHaveBeenCalledTimes(1);
});
