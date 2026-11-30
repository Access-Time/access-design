import { afterEach, expect, test, vi } from "vitest";
import { loadScreenMetadata, loadScreenSource } from "./loadScreenSource";
import { stubStaticDocument } from "../test/staticCanvas";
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

test("loads only the metadata from the local process", async () => {
  response(valid);
  expect(await loadScreenMetadata("screens/a.html")).toEqual(valid.metadata);
});

test("reports HTTP errors and empty source", async () => {
  response(valid, false);
  await expect(loadScreenSource("a.html")).rejects.toThrow("Could not load a.html.");
  response({ ...valid, source: " \n" });
  await expect(loadScreenSource("a.html")).rejects.toThrow("a.html is empty");
});

function staticFiles(files: Record<string, string>) {
  stubStaticDocument("http://example.test/designs/");
  const fetcher = vi.fn(async (url: URL, _init?: RequestInit) => {
    const text = files[url.href];
    return { ok: text !== undefined, text: async () => text ?? "" };
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

test("in a static entry document, loads the screen file by URL with the metadata from the build", async () => {
  const fetcher = staticFiles({ "http://example.test/designs/screens/booking/a%20%23.html": "<p>Choose</p>" });
  expect(await loadScreenSource("screens/booking/a #.html")).toEqual({
    source: "<p>Choose</p>",
    metadata: { name: "Choose", size: { width: 390 }, diagnostics: [] },
  });
  expect(fetcher.mock.calls[0]?.[1]).toEqual({ cache: "no-store" });
  expect(await loadScreenMetadata("screens/booking/a #.html")).toMatchObject({ name: "Choose" });
  expect(fetcher).toHaveBeenCalledOnce();
});

test("in a static entry document, reports screens that the build did not list, missing files, and empty files", async () => {
  staticFiles({});
  await expect(loadScreenSource("screens/new.html")).rejects.toThrow("screens/new.html is not in this build");
  await expect(loadScreenMetadata("screens/new.html")).rejects.toThrow("not in this build");
  await expect(loadScreenSource("screens/booking/a #.html")).rejects.toThrow("Could not load screens/booking/a #.html.");
  staticFiles({ "http://example.test/designs/screens/booking/a%20%23.html": "  " });
  await expect(loadScreenSource("screens/booking/a #.html")).rejects.toThrow("is empty");
});
