import { afterEach, expect, test, vi } from "vitest";
import { canvasMessage, loadSnapshot, shownScreens } from "./appModel";
import { initialStudioState } from "./studioState";
import { staticData, stubStaticDocument } from "../../test/staticCanvas";

afterEach(() => vi.unstubAllGlobals());
const snapshot = { pages: [{ path: "booking" }], screens: [
  { path: "screens/booking/a.html", page: "booking" },
  { path: "screens/booking/mobile/b.html", page: "booking/mobile" },
  { path: "screens/booking-flow/c.html", page: "booking-flow" },
] };

test("filters descendants without matching sibling prefixes", () => {
  expect(shownScreens(initialStudioState)).toEqual([]);
  expect(shownScreens({ ...initialStudioState, snapshot })).toEqual(snapshot.screens);
  expect(shownScreens({ ...initialStudioState, snapshot, selectedPage: "booking" })).toEqual(snapshot.screens.slice(0, 2));
});

test("distinguishes loading, initial failure, empty design folder, and empty page", () => {
  expect(canvasMessage(initialStudioState, [])).toBeUndefined();
  expect(canvasMessage({ ...initialStudioState, loadError: "denied" }, [])).toEqual({ title: "denied", alert: true });
  expect(canvasMessage({ ...initialStudioState, snapshot: { pages: [], screens: [] } }, [])?.title).toBe("No HTML screens found.");
  expect(canvasMessage({ ...initialStudioState, snapshot }, [])?.title).toBe("No screens on this page.");
  expect(canvasMessage({ ...initialStudioState, snapshot }, snapshot.screens)).toBeUndefined();
});

test("loads a validated snapshot without caching", async () => {
  const fetcher = vi.fn().mockResolvedValue({ ok: true, json: async () => snapshot });
  vi.stubGlobal("fetch", fetcher);
  expect(await loadSnapshot()).toEqual(snapshot);
  expect(fetcher).toHaveBeenCalledWith(expect.any(String), { cache: "no-store" });
});

test.each([null, {}, { pages: [null], screens: [] }, { pages: [], screens: [{ path: "a" }] }])("rejects invalid snapshot %j", async (data) => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => data }));
  await expect(loadSnapshot()).rejects.toThrow("unexpected design folder snapshot");
});

test("reports HTTP and transport failures", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 403 }));
  await expect(loadSnapshot()).rejects.toThrow("HTTP 403");
  vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("offline")));
  await expect(loadSnapshot()).rejects.toThrow("offline");
});

test("loads the snapshot of a static entry document without a request", async () => {
  stubStaticDocument("http://example.test/designs/");
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  expect(await loadSnapshot()).toEqual(staticData);
  expect(fetcher).not.toHaveBeenCalled();
});
