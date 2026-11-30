import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { designResourceUrl } from "../lib/designResourceUrl";
import { serveDesignFiles, type DesignFile } from "../test/designFiles";
import { loadScreenMetadata, prepareScreen, ScreenLoadError } from "./prepareScreen";

const mountedScreens: { remove(): void }[] = [];
beforeEach(() => { vi.spyOn(console, "warn").mockImplementation(() => {}); });
afterEach(() => {
  for (const mounted of mountedScreens.splice(0)) mounted.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const href = (path: string) => designResourceUrl(path).href;

function find(root: ParentNode, selector: string): Element {
  const element = root.querySelector(selector);
  if (!element) throw new Error(`The test screen has no ${selector}.`);
  return element;
}

async function mountScreen(files: Record<string, DesignFile>, path = "screens/home.html", versionOf?: (path: string) => number) {
  const served = serveDesignFiles(files);
  const prepared = await prepareScreen(designResourceUrl(path), path, versionOf);
  const host = document.createElement("div");
  document.body.append(host);
  const mounted = prepared.mount(host);
  mountedScreens.push(mounted);
  const screen = host.firstElementChild as HTMLElement;
  return { served, prepared, host, mounted, screen };
}

test("removes scripts, event handlers, srcdoc, autofocus, editing, and javascript: URLs", async () => {
  const { screen } = await mountScreen({ "screens/home.html": `<!doctype html>
    <html><head><script>window.screenRan = true;</script></head>
    <body onload="run()">
      <button onclick="run()" autofocus>Go</button>
      <a id="script-link" href="javascript:run()">Run</a>
      <a id="spaced-link" href="  JavaScript:run()">Run</a>
      <form action="javascript:run()"><input autofocus onfocus="run()"></form>
      <div srcdoc="<p>Nested</p>" contenteditable>Edit</div>
      <iframe src="other.html"></iframe><object data="a.swf"></object><noscript>No script</noscript>
    </body></html>` });

  expect(screen.querySelectorAll("script, iframe, object, noscript")).toHaveLength(0);
  const attributes = Array.from(screen.querySelectorAll("*"), (element) => Array.from(element.attributes, (attribute) => attribute.name)).flat();
  expect(attributes.filter((name) => name.startsWith("on") || ["srcdoc", "autofocus", "contenteditable"].includes(name))).toEqual([]);
  expect(screen.querySelector("#script-link")?.hasAttribute("href")).toBe(false);
  expect(screen.querySelector("#spaced-link")?.hasAttribute("href")).toBe(false);
  expect(screen.querySelector("form")?.hasAttribute("action")).toBe(false);
  expect("screenRan" in window).toBe(false);
});

test("takes design controls out of keyboard focus", async () => {
  const { screen } = await mountScreen({ "screens/home.html": `
    <a href="other.html">Link</a><a>No link</a><button>Go</button><input><div tabindex="2">Card</div><p>Text</p>` });
  const tabIndexes = Array.from(screen.querySelectorAll("ad-body *"), (element) => `${element.localName}:${element.getAttribute("tabindex")}`);
  expect(tabIndexes).toEqual(["a:-1", "a:null", "button:-1", "input:-1", "div:-1", "p:null"]);
});

test("tracks every loaded design file, versions its URL, and leaves navigation and external URLs alone", async () => {
  const versions: Record<string, number> = { "shared/theme.css": 4, "assets/logo.png": 7 };
  const { served, prepared, screen } = await mountScreen({
    "screens/home.html": `<!doctype html><html><head>
      <link rel="stylesheet" href="../shared/theme.css">
      <link rel="stylesheet" href="../shared/missing.css">
      <link rel="alternate stylesheet" href="../shared/alternate.css">
      <link rel="icon" href="../assets/icon.png">
    </head><body>
      <img id="logo" src="../assets/logo.png" srcset="../assets/logo-2x.png 2x">
      <a id="next" href="next.html">Next</a>
      <div id="banner" style="background: url('../assets/banner.png')"></div>
      <img id="remote" src="https://example.com/remote.png">
    </body></html>`,
    "shared/theme.css": '@import url("fonts.css"); body { background: url("../assets/paper.png"); }',
    "shared/fonts.css": '@font-face { font-family: Brand; src: url("../assets/brand.woff2"); }',
  }, "screens/home.html", (path) => versions[path] ?? 0);

  expect(prepared.dependencies).toEqual(new Set([
    "screens/home.html", "shared/theme.css", "shared/missing.css", "shared/fonts.css",
    "assets/paper.png", "assets/brand.woff2", "assets/logo.png", "assets/logo-2x.png", "assets/banner.png",
  ]));
  expect(served.requested()).toEqual(["shared/theme.css?ad-v=4", "shared/missing.css?ad-v=0", "shared/fonts.css?ad-v=0"]);
  expect(screen.querySelector("#logo")?.getAttribute("src")).toBe(`${href("assets/logo.png")}?ad-v=7`);
  expect(screen.querySelector("#logo")?.getAttribute("srcset")).toBe(`${href("assets/logo-2x.png")}?ad-v=0 2x`);
  expect(screen.querySelector("#banner")?.getAttribute("style")).toBe(`background: url("${href("assets/banner.png")}?ad-v=0")`);
  expect(screen.querySelector("#next")?.getAttribute("href")).toBe(href("screens/next.html"));
  expect(screen.querySelector("#remote")?.getAttribute("src")).toBe("https://example.com/remote.png");
});

test("reads linked and imported stylesheets through the given reader, at their versioned URLs", async () => {
  serveDesignFiles({ "screens/home.html": '<link rel="stylesheet" href="../shared/theme.css">' });
  const styles: Record<string, string> = { "/design/shared/theme.css": '@import url("fonts.css"); p { color: red; }', "/design/shared/fonts.css": "p { margin: 0; }" };
  const read = vi.fn(async (url: URL) => styles[url.pathname]);
  await prepareScreen(designResourceUrl("screens/home.html"), "screens/home.html", () => 2, read);
  expect(read.mock.calls.map(([url]) => url.href)).toEqual([`${href("shared/theme.css")}?ad-v=2`, `${href("shared/fonts.css")}?ad-v=2`]);
});

test("reads stylesheet links whose link type has any letter case and skips disabled links", async () => {
  const { served } = await mountScreen({
    "screens/home.html": '<link rel="StyleSheet" href="cased.css"><link rel="stylesheet" disabled href="disabled.css">',
    "screens/cased.css": "p { color: red; }",
  });
  expect(served.requested()).toEqual(["screens/cased.css?ad-v=0"]);
});

test("loads a screen whose url() values hold out-of-range CSS escapes", async () => {
  const { prepared, screen } = await mountScreen({
    "screens/home.html": `<style>body { background: url("../assets/paper\\110000.png"); }</style>
      <div id="banner" style="background: url(../assets/banner\\110000.png)"></div>`,
  });
  expect(prepared.dependencies).toEqual(new Set(["screens/home.html", "assets/paper\uFFFD.png", "assets/banner\uFFFD.png"]));
  expect(screen.querySelector("#banner")?.getAttribute("style")).toBe(`background: url("${href("assets/banner\uFFFD.png")}?ad-v=0")`);
});

test("passes the screen metadata through and loads it on its own", async () => {
  const files = { "screens/home.html": "<p>Home</p>" };
  serveDesignFiles(files);
  const prepared = await prepareScreen(designResourceUrl("screens/home.html"), "screens/home.html");
  expect(prepared).toMatchObject({ name: "screens/home.html", size: {}, diagnostics: [] });
  expect(await loadScreenMetadata("screens/home.html")).toEqual({ name: "screens/home.html", size: {}, diagnostics: [] });
});

test("rejects when the screen or one of its stylesheets cannot be read", async () => {
  serveDesignFiles({ "screens/locked.html": { status: 500 }, "screens/home.html": '<link rel="stylesheet" href="theme.css">', "screens/theme.css": { status: 500 } });
  await expect(prepareScreen(designResourceUrl("screens/locked.html"), "screens/locked.html")).rejects.toThrow("Could not load screens/locked.html.");
  await expect(prepareScreen(designResourceUrl("screens/home.html"), "screens/home.html")).rejects.toThrow("Could not load screens/theme.css.");
});

test("a rejection carries the design files found before the failure", async () => {
  serveDesignFiles({
    "screens/locked.html": { status: 500 },
    "screens/home.html": `<link rel="stylesheet" href="../shared/theme.css"><link rel="stylesheet" href="../shared/new.css">
      <link rel="stylesheet" href="../shared/later.css">`,
    "shared/theme.css": "p { color: red; }",
    "shared/new.css": { status: 500 },
    "shared/later.css": "p { margin: 0; }",
  });
  const failure = async (path: string) => {
    const error: unknown = await prepareScreen(designResourceUrl(path), path).catch((reason: unknown) => reason);
    if (!(error instanceof ScreenLoadError)) throw new Error("prepareScreen did not reject with a ScreenLoadError.");
    return error;
  };
  const locked = await failure("screens/locked.html");
  expect(locked.message).toBe("Could not load screens/locked.html.");
  expect(locked.dependencies).toEqual(new Set(["screens/locked.html"]));
  const home = await failure("screens/home.html");
  expect(home.message).toBe("Could not load shared/new.css.");
  // `later.css` comes after the failure, so it is not known yet.
  expect(home.dependencies).toEqual(new Set(["screens/home.html", "shared/theme.css", "shared/new.css"]));
});

test("mounts the document copy with scoped styles, authored size, and the page background", async () => {
  const { screen, mounted } = await mountScreen({
    "screens/home.html": `<!doctype html><html lang="en" class="theme"><head><style>
      html { width: 390px; }
      body { height: 844px; background-color: rgb(1, 2, 3); }
      p { color: rgb(0, 128, 0); }
    </style></head><body class="page"><p>Inside</p></body></html>`,
  });
  const outside = document.createElement("p");
  document.body.append(outside);

  expect(screen.getAttribute("data-ad-screen")).toBe("screens/home.html");
  expect(screen.querySelector(":scope > ad-html")?.getAttribute("class")).toBe("theme");
  expect(screen.querySelector(":scope > ad-html")?.getAttribute("lang")).toBe("en");
  expect(screen.querySelector(":scope > ad-html > ad-body")?.getAttribute("class")).toBe("page");
  expect(mounted.cssSize).toEqual({ width: 390, height: 844 });
  expect(screen.style.backgroundColor).toBe("rgb(1, 2, 3)");
  expect(getComputedStyle(find(screen, "p")).color).toBe("rgb(0, 128, 0)");
  expect(getComputedStyle(outside).color).not.toBe("rgb(0, 128, 0)");
});

test("keeps the styles of two screens apart", async () => {
  const first = await mountScreen({ 'screens/say "hi".html': "<style>p { color: rgb(255, 0, 0); }</style><p>First</p>" }, 'screens/say "hi".html');
  const second = await mountScreen({ "screens/b.html": "<style>p { color: rgb(0, 0, 255); }</style><p>Second</p>" }, "screens/b.html");
  expect(getComputedStyle(find(first.screen, "p")).color).toBe("rgb(255, 0, 0)");
  expect(getComputedStyle(find(second.screen, "p")).color).toBe("rgb(0, 0, 255)");
});

test("removing a mounted screen removes its element, its stylesheet, and its inert listeners", async () => {
  const { host, mounted, screen } = await mountScreen({ "screens/home.html": "<style>p { color: rgb(0, 128, 0); }</style><a href=\"#next\">Next</a>" });
  const link = find(screen, "a");
  const sheetCount = document.adoptedStyleSheets.length;
  expect(link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))).toBe(false);

  mountedScreens.splice(0);
  mounted.remove();

  expect(host.childElementCount).toBe(0);
  expect(document.adoptedStyleSheets).toHaveLength(sheetCount - 1);
  const scopes = document.adoptedStyleSheets.flatMap((sheet) => Array.from(sheet.cssRules)).filter((rule) => rule instanceof CSSScopeRule);
  expect(scopes).toEqual([]);
  expect(link.dispatchEvent(new Event("mousedown", { bubbles: true, cancelable: true }))).toBe(true);
});
