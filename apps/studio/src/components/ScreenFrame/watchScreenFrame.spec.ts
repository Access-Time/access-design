import { afterEach, expect, test, vi } from "vitest";
import type { ArrangementMetadataDiagnostic, PartialScreenSize } from "@access-design/shared/screenMetadata";
import type { PreparedScreen } from "../../rendering";
import { embeddedDesignUrl } from "../../lib/designResourceUrl";
import { changeFeed, deferred } from "../../test/async";
import { serveDesignFiles, type DesignFile } from "../../test/designFiles";
import { prepared } from "../../test/preparedScreen";
import { resolveFrameSize, watchScreenFrame, type FrameState } from "./watchScreenFrame";

afterEach(() => {
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

type Load = NonNullable<Parameters<typeof watchScreenFrame>[3]>;

/** Watches `screens/a.html` and records each state, each mount and removal, and each reported size in one log. */
function watch(load: Load, changes = changeFeed()) {
  const log: string[] = [];
  let state: FrameState | undefined;
  const stop = watchScreenFrame("screens/a.html", changes.feed, {
    onState(next) {
      state = next;
      log.push(next.status === "ready" ? `state ${next.name} ${next.size.width}x${next.size.height}` : `state ${next.status}`);
    },
    onFrameSize(path, size) {
      log.push(size ? `report ${path} ${size.width}x${size.height}` : `withdraw ${path}`);
    },
  }, load);
  return {
    changes,
    log,
    stop,
    state(): FrameState {
      if (!state) throw new Error("The frame published no state.");
      return state;
    },
    ready() {
      if (state?.status !== "ready") throw new Error(`The frame is ${state?.status ?? "unpublished"}, not ready.`);
      return state;
    },
  };
}

/** A version named `name` that shows its name in the host and logs its mount and removal. */
function version(log: () => string[], name: string, size: PartialScreenSize = {}, cssSize: PartialScreenSize = {}): PreparedScreen {
  return {
    ...prepared(),
    name,
    size,
    mount(host) {
      log().push(`mount ${name}`);
      const shown = document.createElement("p");
      shown.textContent = name;
      host.append(shown);
      return { cssSize, remove: () => { log().push(`remove ${name}`); shown.remove(); } };
    },
  };
}

const settle = async () => { await Promise.resolve(); await Promise.resolve(); };

test("loads an exported screen relative to the embedded base with its embedded files", async () => {
  const changes = changeFeed();
  const path = "screens/a.html";
  const files = { text: { [path]: "<title>Exported</title>" }, assets: {} };
  changes.feed.embeddedFiles = files;
  const load = vi.fn<Load>().mockResolvedValue(prepared());
  const frame = watch(load, changes);
  try {
    await settle();
    expect(load).toHaveBeenCalledExactlyOnceWith(
      new URL(path, embeddedDesignUrl), path, changes.feed.versionOf, expect.any(AbortSignal), files,
    );
    expect(frame.state().status).toBe("ready");
  } finally {
    frame.stop();
  }
});

test("frame size takes each axis from metadata, then authored CSS, then the fallback size", () => {
  expect(resolveFrameSize({ width: 390, height: 844 }, { width: 800, height: 600 })).toEqual({ width: 390, height: 844 });
  expect(resolveFrameSize({ width: 390 }, { width: 800, height: 600 })).toEqual({ width: 390, height: 600 });
  expect(resolveFrameSize({ height: 844 }, { width: 800 })).toEqual({ width: 800, height: 844 });
  expect(resolveFrameSize({}, { width: 800 })).toEqual({ width: 800, height: 1080 });
  expect(resolveFrameSize({}, {})).toEqual({ width: 1920, height: 1080 });
  expect(resolveFrameSize()).toEqual({ width: 1920, height: 1080 });
  expect(resolveFrameSize({ width: 390.5 }, { height: 843.25 })).toEqual({ width: 390.5, height: 843.25 });
});

test("attach mounts the shown version, reads its CSS size, publishes the state, then reports the size", async () => {
  let frame!: ReturnType<typeof watch>;
  frame = watch(vi.fn().mockResolvedValue(version(() => frame.log, "Home", { width: 320 }, { width: 900, height: 600 })));
  expect(frame.state()).toEqual({ status: "loading" });
  await settle();
  // Before attach the size is provisional and nothing is reported.
  expect(frame.log).toEqual(["state loading", "state Home 320x1080"]);

  const host = document.createElement("div");
  const detach = frame.ready().attach(host);
  expect(frame.log.slice(2)).toEqual(["mount Home", "state Home 320x600", "report screens/a.html 320x600"]);
  expect(host.textContent).toBe("Home");

  detach();
  expect(frame.log.slice(5)).toEqual(["remove Home"]);
  expect(host.textContent).toBe("");
  frame.stop();
});

test("a new version mounts only after the earlier version is removed, whatever order attach and detach arrive in", async () => {
  let frame!: ReturnType<typeof watch>;
  const log = () => frame.log;
  const load = vi.fn()
    .mockResolvedValueOnce(version(log, "One", {}, { width: 800, height: 600 }))
    .mockResolvedValueOnce(version(log, "Two", {}, { width: 400, height: 600 }))
    .mockResolvedValueOnce(version(log, "Three", {}, { width: 400, height: 600 }));
  frame = watch(load);
  await settle();
  const host = document.createElement("div");
  const first = frame.ready();
  const detachFirst = first.attach(host);

  frame.changes.emit(["screens/a.html"]); await settle();
  const second = frame.ready();
  expect(second.attach).not.toBe(first.attach);
  // The earlier version stays until the new one is attached.
  expect(host.textContent).toBe("One");
  frame.log.length = 0;
  second.attach(host);
  expect(frame.log).toEqual(["remove One", "mount Two", "state Two 400x600", "report screens/a.html 400x600"]);

  // A late detach or attach of the earlier version leaves the new one in place.
  frame.log.length = 0;
  detachFirst();
  expect(first.attach(host)()).toBeUndefined();
  expect(frame.log).toEqual([]);
  expect(host.textContent).toBe("Two");

  // A version with the same size is not reported again.
  frame.changes.emit(["screens/a.html"]); await settle();
  frame.ready().attach(host);
  expect(frame.log).toEqual(["state Three 1920x1080", "remove Two", "mount Three", "state Three 400x600"]);
  frame.stop();
});

test("stop removes the mounted screen, withdraws the size, and ignores later loads and attaches", async () => {
  let frame!: ReturnType<typeof watch>;
  const pending = deferred<PreparedScreen>();
  const load = vi.fn().mockResolvedValueOnce(version(() => frame.log, "One")).mockReturnValueOnce(pending.promise);
  frame = watch(load);
  await settle();
  const host = document.createElement("div");
  const shown = frame.ready();
  shown.attach(host);
  frame.changes.emit(["screens/a.html"]);
  frame.log.length = 0;

  frame.stop();
  expect(frame.log).toEqual(["remove One", "withdraw screens/a.html"]);
  expect(frame.changes.listeners.size).toBe(0);
  pending.resolve(version(() => frame.log, "Two")); await settle();
  shown.attach(host);
  expect(frame.log).toEqual(["remove One", "withdraw screens/a.html"]);
  expect(host.textContent).toBe("");
});

test("a failed first load shows and reports the fallback size", async () => {
  const frame = watch(vi.fn().mockRejectedValue(new Error("Could not load screens/a.html.")));
  await settle();
  expect(frame.state()).toEqual({ status: "failed", size: { width: 1920, height: 1080 }, message: "Could not load screens/a.html." });
  expect(frame.log).toEqual(["state loading", "state failed", "report screens/a.html 1920x1080"]);
  frame.stop();
});

test("frame messages show the diagnostics of a first invalid version, then the problems of a rejected version", async () => {
  const load = vi.fn().mockResolvedValueOnce(prepared(true)).mockResolvedValueOnce(prepared()).mockResolvedValueOnce(prepared(true));
  const frame = watch(load);
  await settle();
  expect(frame.ready().messages).toEqual(["Invalid width"]);
  frame.changes.emit("all"); await settle();
  expect(frame.ready().messages).toEqual([]);
  const host = document.createElement("div");
  const attach = frame.ready().attach;
  attach(host);
  frame.changes.emit("all"); await settle();
  expect(frame.ready()).toMatchObject({ messages: ["Invalid width", "Showing the last valid version of this screen."], attach });
  frame.stop();
});

test("retains valid versions after invalid updates and failures, then recovers", async () => {
  const good = prepared(), bad = prepared(true);
  const load = vi.fn().mockResolvedValueOnce(good).mockResolvedValueOnce(bad).mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(good);
  const frame = watch(load);
  await Promise.resolve();
  frame.changes.emit(["assets/unrelated.css"]);
  expect(load).toHaveBeenCalledTimes(1);
  frame.changes.emit(["assets/a.css"]);
  await Promise.resolve();
  expect(frame.ready().messages).toEqual(["Invalid width", "Showing the last valid version of this screen."]);
  const kept = frame.ready().attach;
  frame.changes.emit("all"); await Promise.resolve();
  expect(frame.ready()).toMatchObject({ messages: ["offline", "Showing the last valid version of this screen."], attach: kept });
  frame.changes.emit("all"); await Promise.resolve();
  expect(frame.ready()).toMatchObject({ messages: [], attach: kept });
  frame.stop();
  expect(frame.changes.listeners.size).toBe(0);
});

test("initial errors become failures and initial invalid versions still display diagnostics", async () => {
  const load = vi.fn().mockRejectedValueOnce("denied").mockResolvedValue(prepared(true));
  const frame = watch(load);
  await Promise.resolve();
  expect(frame.state()).toMatchObject({ status: "failed", message: "denied" });
  frame.changes.emit("all"); await Promise.resolve();
  expect(frame.ready().messages).toEqual(["Invalid width"]);
  frame.stop();
});

test("keeps old and rejected dependencies until a valid replacement removes obsolete assets", async () => {
  const old = { ...prepared(), dependencies: new Set(["screens/a.html", "old.css"]) };
  const rejected = { ...prepared(true), dependencies: new Set(["screens/a.html", "new.css"]) };
  const recovered = { ...prepared(), dependencies: new Set(["screens/a.html", "new.css"]) };
  const load = vi.fn().mockResolvedValueOnce(old).mockResolvedValueOnce(rejected).mockResolvedValueOnce(rejected).mockResolvedValue(recovered);
  const { changes, stop } = watch(load);
  await Promise.resolve();
  changes.emit(["screens/a.html"]); await Promise.resolve();
  changes.emit(["old.css"]); await Promise.resolve();
  expect(load).toHaveBeenCalledTimes(3);
  changes.emit(["new.css"]); await Promise.resolve();
  expect(load).toHaveBeenCalledTimes(4);
  changes.emit(["old.css"]);
  expect(load).toHaveBeenCalledTimes(4);
  changes.emit(["new.css"]); await Promise.resolve();
  expect(load).toHaveBeenCalledTimes(5);
  stop();
});

test("mounts a real screen and reports the size from its authored CSS", async () => {
  serveDesignFiles({
    "screens/a.html": "<!doctype html><html><head><style>html { width: 390px; } body { height: 844px; }</style></head><body><p>Inside</p></body></html>",
  });
  const sizes: unknown[] = [];
  let state: FrameState | undefined;
  const stop = watchScreenFrame("screens/a.html", changeFeed().feed, {
    onState: (next) => { state = next; },
    onFrameSize: (_path, size) => sizes.push(size),
  });
  await vi.waitFor(() => expect(state?.status).toBe("ready"));
  if (state?.status !== "ready") throw new Error("The screen did not load.");
  const host = document.createElement("div");
  document.body.append(host);

  state.attach(host);
  expect(host.querySelector("ad-body p")?.textContent).toBe("Inside");
  expect(state).toMatchObject({ size: { width: 390, height: 844 } });
  expect(sizes).toEqual([{ width: 390, height: 844 }]);

  stop();
  expect(host.childElementCount).toBe(0);
  expect(sizes).toEqual([{ width: 390, height: 844 }, undefined]);
});

test("a fix to a stylesheet that failed to load reloads the screen and clears the rejection", async () => {
  const files: Record<string, DesignFile> = { "screens/a.html": "<!doctype html><p>One</p>" };
  serveDesignFiles(files);
  const changes = changeFeed();
  let state: FrameState | undefined;
  const stop = watchScreenFrame("screens/a.html", changes.feed, { onState: (next) => { state = next; } });
  await vi.waitFor(() => expect(state?.status).toBe("ready"));

  // The screen links a new stylesheet that cannot be read yet, for example during a save.
  files["screens/a.html"] = '<!doctype html><link rel="stylesheet" href="../shared/new.css"><p>Two</p>';
  files["shared/new.css"] = { status: 500 };
  changes.emit(["screens/a.html"]);
  await vi.waitFor(() => expect(state).toMatchObject({ messages: ["Could not load shared/new.css.", "Showing the last valid version of this screen."] }));

  // Only the stylesheet changes.
  files["shared/new.css"] = "p { color: red; }";
  changes.emit(["shared/new.css"]);
  await vi.waitFor(() => expect(state).toMatchObject({ status: "ready", messages: [] }));
  if (state?.status !== "ready") throw new Error("The screen did not reload.");
  const host = document.createElement("div");
  document.body.append(host);
  state.attach(host);
  expect(host.querySelector("ad-body p")?.textContent).toBe("Two");
  stop();
});

test("loads with the screen URL, path, and versions, and stopping the frame aborts the load", async () => {
  const pending = deferred<PreparedScreen>();
  const load = vi.fn((_url: URL, _path: string, _versionOf: (path: string) => number, _signal: AbortSignal) => pending.promise);
  const frame = watch(load);
  const [url, path, versionOf, signal] = load.mock.calls[0] ?? [];
  expect(url?.pathname).toBe("/screens/a.html");
  expect(path).toBe("screens/a.html");
  expect(versionOf).toBe(frame.changes.feed.versionOf);
  expect(signal?.aborted).toBe(false);
  frame.stop();
  expect(signal?.aborted).toBe(true);
});

test("reports the arrangement metadata of the shown version when it changes, keeps it while a newer version is rejected, and withdraws it on stop", async () => {
  const invalidRow: ArrangementMetadataDiagnostic = { code: "invalid-arrangement-metadata", axis: "row", metadataName: "access-design-row", values: ["1.5"], message: "Invalid row" };
  const arranged = (arrangementMetadata: PreparedScreen["arrangementMetadata"], invalidSize = false): PreparedScreen => ({ ...prepared(invalidSize), arrangementMetadata });
  const load = vi.fn()
    .mockResolvedValueOnce(arranged({ row: 1, column: 2, diagnostics: [] }))
    .mockResolvedValueOnce(arranged({ row: 1, column: 2, diagnostics: [] }))
    .mockResolvedValueOnce(arranged({ row: 5, diagnostics: [] }, true))
    .mockResolvedValueOnce(arranged({ diagnostics: [invalidRow] }));
  const changes = changeFeed();
  const reports: unknown[] = [];
  const stop = watchScreenFrame("screens/a.html", changes.feed, {
    onState() {},
    onArrangementMetadata: (path, metadata) => reports.push([path, metadata]),
  }, load);
  await settle();
  expect(reports).toEqual([["screens/a.html", { row: 1, column: 2, diagnostics: [] }]]);
  // Equal arrangement metadata is not reported again.
  changes.emit("all"); await settle();
  expect(reports).toHaveLength(1);
  // A version rejected for its size keeps the arrangement metadata of the shown version.
  changes.emit("all"); await settle();
  expect(reports).toHaveLength(1);
  changes.emit("all"); await settle();
  expect(reports.slice(1)).toEqual([["screens/a.html", { diagnostics: [invalidRow] }]]);
  stop();
  expect(reports.slice(2)).toEqual([["screens/a.html", undefined]]);
});

test("resolves the screen links of the shown version against the current data, and again when the data changes", async () => {
  const screenA = { path: "screens/a.html", page: "", name: "A" };
  const screenB = { path: "screens/b.html", page: "", name: "B" };
  const changes = changeFeed({ pages: [], screens: [screenA, screenB] });
  const linked = (name: string): PreparedScreen => ({
    ...prepared(),
    name,
    mount(host) {
      host.innerHTML = '<div data-ad-screen="screens/a.html"><a data-ad-screen-link data-access-design-link="b.html">B</a></div>';
      return { cssSize: {}, remove: () => host.replaceChildren() };
    },
  });
  const load = vi.fn<Load>().mockResolvedValueOnce(linked("One")).mockResolvedValueOnce(linked("Two"));
  const frame = watch(load, changes);
  await settle();
  const host = document.createElement("div");
  frame.ready().attach(host);
  const unavailable = () => host.querySelector("a")?.hasAttribute("data-ad-screen-link-unavailable");
  expect(unavailable()).toBe(false);

  changes.feed.data = () => ({ pages: [], screens: [screenA] });
  changes.emit(["screens/b.html"]); await settle();
  expect(load).toHaveBeenCalledOnce();
  expect(unavailable()).toBe(true);

  // A new version is resolved against the data when it is attached.
  changes.emit(["screens/a.html"]); await settle();
  frame.ready().attach(host);
  expect(unavailable()).toBe(true);

  changes.feed.data = () => ({ pages: [], screens: [screenA, screenB] });
  changes.emit(["screens/b.html"]); await settle();
  expect(unavailable()).toBe(false);

  frame.stop();
  expect(changes.listeners.size).toBe(0);
});

test("a version with only arrangement diagnostics replaces the shown version and keeps frame messages empty", async () => {
  const invalidColumn: ArrangementMetadataDiagnostic = { code: "duplicate-arrangement-metadata", axis: "column", metadataName: "access-design-column", values: ["1", "1"], message: "Duplicate column" };
  const load = vi.fn()
    .mockResolvedValueOnce({ ...prepared(), name: "One" })
    .mockResolvedValueOnce({ ...prepared(), name: "Two", arrangementMetadata: { diagnostics: [invalidColumn] } });
  const frame = watch(load);
  await settle();
  const first = frame.ready().attach;
  frame.changes.emit(["screens/a.html"]); await settle();
  expect(frame.ready()).toMatchObject({ name: "Two", messages: [] });
  expect(frame.ready().attach).not.toBe(first);
  frame.stop();
});
