import { afterEach, expect, test, vi } from "vitest";
import { embeddedDesignUrl } from "../../lib/designResourceUrl";
import { entryData, entryPage } from "../../test/entryDocument";
import { designSourceOf, readDesignSource } from "./designSource";

afterEach(() => vi.unstubAllGlobals());

const folderData = { pages: entryData.pages, screens: entryData.screens };
const live = { ...entryData, kind: "live" as const, designFolderId: "a1", live: { instanceId: "a", revision: 2 } };
const embeddedFiles = { text: { "screens/booking/a #.html": "<p>Choose</p>" }, assets: {} };
const exported = { ...entryData, kind: "export" as const, embeddedFiles };

/** Records each event stream that a design source opens. */
function stubEventSource() {
  const opened: string[] = [];
  const closed: string[] = [];
  vi.stubGlobal("EventSource", class {
    onmessage?: unknown;
    constructor(readonly url: string) { opened.push(url); }
    close() { closed.push(this.url); }
  });
  return { opened, closed };
}

test("a live entry document follows the event stream and keeps the URL, storage, and layout of Studio", () => {
  const events = stubEventSource();
  const source = designSourceOf(live, "/index.html");
  expect(source.changes.data()).toEqual(folderData);
  expect(source.loadError).toBeUndefined();
  expect(source.capabilities).toEqual({
    locationSync: true,
    screenListsKey: expect.stringContaining('"a1"'),
    showAllScreens: false,
    embeddedLayout: false,
  });
  const stop = source.follow();
  expect(events.opened).toEqual(["api/events"]);
  stop();
  expect(events.closed).toEqual(["api/events"]);
  expect(source.files.installFonts).toBeUndefined();
});

test("a live entry document gives the read error of the local process", () => {
  const failed = { ...live, pages: [], screens: [], live: { instanceId: "a", revision: 0, readError: "EACCES" } };
  expect(designSourceOf(failed, "/").changes.readError()).toBe("EACCES");
});

test("a built entry document reads served files, never opens the event stream, and stores choices by its folder URL", () => {
  const events = stubEventSource();
  const source = designSourceOf(entryData, "/one/.design/index.html");
  expect(source.changes.data()).toEqual(folderData);
  expect(source.changes.readError()).toBeUndefined();
  expect(source.capabilities).toEqual({
    locationSync: true,
    screenListsKey: designSourceOf(entryData, "/one/.design/").capabilities.screenListsKey,
    showAllScreens: false,
    embeddedLayout: false,
  });
  source.follow()();
  expect(events.opened).toEqual([]);
  expect(source.files.installFonts).toBeUndefined();
});

test("an exported entry document reads its embedded files, shows all screens in the embedded layout, and stores nothing", async () => {
  const events = stubEventSource();
  const source = designSourceOf(exported, "/review.html");
  expect(source.changes.data()).toEqual(folderData);
  expect(source.capabilities).toEqual({ locationSync: false, showAllScreens: true, embeddedLayout: true });
  source.follow()();
  expect(events.opened).toEqual([]);
  expect(source.files.urlOf("screens/booking/a #.html").href).toBe(new URL("screens/booking/a%20%23.html", embeddedDesignUrl).href);
  await expect(source.files.readScreen("screens/booking/a #.html").source()).resolves.toBe("<p>Choose</p>");
  expect(source.files.installFonts).toBeTypeOf("function");
});

test("stores screen list choices per design folder: by folder ID when served live, by document URL when built", () => {
  const key = (data: Parameters<typeof designSourceOf>[0], pathname: string) => designSourceOf(data, pathname).capabilities.screenListsKey;
  expect(key(live, "/")).not.toBe(key({ ...live, designFolderId: "b2" }, "/"));
  expect(key(live, "/")).toBe(key(live, "/index.html"));
  const built = key(entryData, "/one/.design/index.html");
  expect(key(entryData, "/one/.design/")).toBe(built);
  expect(key(entryData, "/two/.design/index.html")).not.toBe(built);
  expect(key(live, "/one/.design/")).not.toBe(built);
});

test("reads the kind of the entry document on the page", () => {
  const capabilities = (data: Parameters<typeof designSourceOf>[0]) => designSourceOf(data, "/").capabilities;
  expect(readDesignSource(entryPage(JSON.stringify(live))).capabilities).toEqual(capabilities(live));
  expect(readDesignSource(entryPage(JSON.stringify(exported))).capabilities).toEqual(capabilities(exported));
  expect(readDesignSource(entryPage()).capabilities).toEqual(capabilities(entryData));
  expect(capabilities(live)).not.toEqual(capabilities(entryData));
});

test("an entry document without valid data gives an empty built source with the error", () => {
  const source = readDesignSource(entryPage(null, "/one/.design/"));
  expect(source.loadError).toContain("Run access-design build again");
  expect(source.changes.data()).toEqual({ pages: [], screens: [] });
  expect(source.capabilities).toEqual(designSourceOf(entryData, "/one/.design/index.html").capabilities);
});
