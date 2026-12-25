import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { designResourceUrl } from "../lib/designResourceUrl";
import { memoryDesignFiles, memoryDesignUrl } from "../test/memoryDesignFiles";
import type { DesignFile } from "../test/designFiles";
import { prepareScreen, ScreenLoadError } from "./prepareScreen";

const mountedScreens: { remove(): void }[] = [];
beforeEach(() => { vi.spyOn(console, "warn").mockImplementation(() => {}); });
afterEach(() => {
  for (const mounted of mountedScreens.splice(0)) mounted.remove();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const href = (path: string) => designResourceUrl(path, memoryDesignUrl).href;

function find(root: ParentNode, selector: string): Element {
  const element = root.querySelector(selector);
  if (!element) throw new Error(`The test screen has no ${selector}.`);
  return element;
}

async function mountScreen(files: Record<string, DesignFile>, path = "screens/home.html") {
  const served = memoryDesignFiles(files);
  const prepared = await prepareScreen(path, served.files);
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

test("keeps screen links in keyboard focus after it takes design controls out of focus", async () => {
  const { screen } = await mountScreen({ "screens/home.html": `
    <div id="card" data-access-design-link="next.html">Card</div>
    <button id="button" data-access-design-link="next.html">Go</button>
    <a id="anchor" href="next.html" data-access-design-link="next.html">Next</a>
    <a id="plain" href="next.html">Plain</a><button id="control">Control</button>
    <div id="forged" data-ad-screen-link>Forged</div>` });
  const state = (id: string) => {
    const element = find(screen, `#${id}`);
    return [element.hasAttribute("data-ad-screen-link"), element.getAttribute("tabindex"), element.getAttribute("role")];
  };
  expect(state("card")).toEqual([true, "0", "link"]);
  expect(state("button")).toEqual([true, "0", null]);
  expect(state("anchor")).toEqual([true, "0", null]);
  expect(state("plain")).toEqual([false, "-1", null]);
  expect(state("control")).toEqual([false, "-1", null]);
  expect(state("forged")).toEqual([false, null, null]);
});

test("tracks every loaded design file, resolves its URL, and leaves navigation and external URLs alone", async () => {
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
  });

  expect(prepared.dependencies).toEqual(new Set([
    "screens/home.html", "shared/theme.css", "shared/missing.css", "shared/fonts.css",
    "assets/paper.png", "assets/brand.woff2", "assets/logo.png", "assets/logo-2x.png", "assets/banner.png",
  ]));
  expect(served.requested()).toEqual(["screens/home.html", "shared/theme.css", "shared/missing.css", "shared/fonts.css"]);
  expect(screen.querySelector("#logo")?.getAttribute("src")).toBe(href("assets/logo.png"));
  expect(screen.querySelector("#logo")?.getAttribute("srcset")).toBe(`${href("assets/logo-2x.png")} 2x`);
  expect(screen.querySelector("#banner")?.getAttribute("style")).toBe(`background: url("${href("assets/banner.png")}")`);
  expect(screen.querySelector("#next")?.getAttribute("href")).toBe("#access-design-inert-link");
  expect(screen.querySelector("#remote")?.getAttribute("src")).toBe("https://example.com/remote.png");
});

test("gives every link a target in the same document, so a host page does not stop its click, and keeps it a link", async () => {
  const { screen } = await mountScreen({ "screens/home.html": `
    <style>a[href] { color: rgb(1, 2, 3); } a:any-link { text-decoration-line: line-through; }</style>
    <a id="relative" href="next.html">Next</a>
    <a id="external" href="https://example.com/">External</a>
    <a id="fragment" href="#top">Top</a>
    <map name="m"><area id="area" href="next.html" alt="Next"></map>
    <svg><a id="svg-link" href="next.html"><text>Next</text></a><a id="xlink" xlink:href="next.html"><text>Old</text></a></svg>
    <form id="form" action="send.html"></form>
    <blockquote id="quote" cite="source.html"></blockquote>` });
  for (const id of ["relative", "external", "fragment", "area", "svg-link"]) {
    expect(find(screen, `#${id}`).getAttribute("href"), id).toBe("#access-design-inert-link");
  }
  expect(find(screen, "#xlink").getAttribute("xlink:href")).toBe("#access-design-inert-link");
  // Other navigation URLs are not links that a host page stops, so they stay resolved.
  expect(find(screen, "#form").getAttribute("action")).toBe(href("screens/send.html"));
  expect(find(screen, "#quote").getAttribute("cite")).toBe(href("screens/source.html"));

  const link = find(screen, "#relative");
  expect(link.matches(":any-link")).toBe(true);
  expect(getComputedStyle(link).color).toBe("rgb(1, 2, 3)");
  expect(getComputedStyle(link).textDecorationLine).toBe("line-through");
});

test("reads stylesheet links whose link type has any letter case and skips disabled links", async () => {
  const { served } = await mountScreen({
    "screens/home.html": '<link rel="StyleSheet" href="cased.css"><link rel="stylesheet" disabled href="disabled.css">',
    "screens/cased.css": "p { color: red; }",
  });
  expect(served.requested()).toEqual(["screens/home.html", "screens/cased.css"]);
});

test("loads a screen whose url() values hold out-of-range CSS escapes", async () => {
  const { prepared, screen } = await mountScreen({
    "screens/home.html": `<style>body { background: url("../assets/paper\\110000.png"); }</style>
      <div id="banner" style="background: url(../assets/banner\\110000.png)"></div>`,
  });
  expect(prepared.dependencies).toEqual(new Set(["screens/home.html", "assets/paper\uFFFD.png", "assets/banner\uFFFD.png"]));
  expect(screen.querySelector("#banner")?.getAttribute("style")).toBe(`background: url("${href("assets/banner\uFFFD.png")}")`);
});

test("reads the name, size, and metadata diagnostics from the source that it renders", async () => {
  const { files } = memoryDesignFiles({
    "screens/sized.html": `<title> Small\n foundations </title><meta name=" Access-Design-Width " content="500">
      <meta name="access-design-height" content="400"><template><meta name="access-design-width" content="1"></template>`,
    "screens/booking-flow_start.html": '<svg><title>Icon</title></svg><meta name="access-design-height" content="tall"><p>Start</p>',
  });
  const prepare = (path: string) => prepareScreen(path, files);
  expect(await prepare("screens/sized.html")).toMatchObject({ name: "Small foundations", size: { width: 500, height: 400 }, diagnostics: [] });
  // Without an HTML title, the name comes from the file name. A title inside SVG does not count.
  expect(await prepare("screens/booking-flow_start.html")).toMatchObject({
    name: "Booking flow start",
    size: {},
    diagnostics: [{ code: "invalid-dimension-metadata", axis: "height", values: ["tall"] }],
  });
});

test("rejects when the screen or one of its stylesheets cannot be read", async () => {
  const { files } = memoryDesignFiles({
    "screens/locked.html": { status: 500 },
    "screens/home.html": '<link rel="stylesheet" href="theme.css">',
    "screens/theme.css": { status: 500 },
  });
  const prepare = (path: string) => prepareScreen(path, files);
  await expect(prepare("screens/locked.html")).rejects.toThrow("Could not load screens/locked.html.");
  await expect(prepare("screens/missing.html")).rejects.toThrow("Could not load screens/missing.html.");
  await expect(prepare("screens/home.html")).rejects.toThrow("Could not load screens/theme.css.");
});

test("a rejection carries the design files found before the failure", async () => {
  const { files } = memoryDesignFiles({
    "screens/locked.html": { status: 500 },
    "screens/home.html": `<link rel="stylesheet" href="../shared/theme.css"><link rel="stylesheet" href="../shared/new.css">
      <link rel="stylesheet" href="../shared/later.css">`,
    "shared/theme.css": "p { color: red; }",
    "shared/new.css": { status: 500 },
    "shared/later.css": "p { margin: 0; }",
  });
  const failure = async (path: string) => {
    const error: unknown = await prepareScreen(path, files).catch((reason: unknown) => reason);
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

async function mountScreens(files: Record<string, DesignFile>, paths: string[]) {
  const memory = memoryDesignFiles(files);
  const screens: HTMLElement[] = [];
  for (const path of paths) {
    const prepared = await prepareScreen(path, memory.files);
    const host = document.createElement("div");
    document.body.append(host);
    mountedScreens.push(prepared.mount(host));
    screens.push(host.firstElementChild as HTMLElement);
  }
  return screens;
}

const screenSheetRules = () =>
  document.adoptedStyleSheets.flatMap((sheet) => Array.from(sheet.cssRules)).filter((rule) => !(rule instanceof CSSLayerBlockRule));

test("screens that use the same stylesheet share one adopted sheet, with its document-wide rules once", async () => {
  const before = document.adoptedStyleSheets.length;
  const screens = await mountScreens({
    "shared/theme.css": '@font-face { font-family: Brand; src: url("brand.woff2"); } p { color: rgb(0, 128, 0); }',
    "screens/a.html": '<link rel="stylesheet" href="../shared/theme.css"><p>A</p>',
    "screens/b.html": '<link rel="stylesheet" href="../shared/theme.css"><p>B</p>',
    "screens/c.html": '<link rel="stylesheet" href="../shared/theme.css"><style>p { color: rgb(0, 0, 255); }</style><p>C</p>',
  }, ["screens/a.html", "screens/b.html", "screens/c.html"]);

  // The theme sheet once, and the inline style of the third screen.
  expect(document.adoptedStyleSheets.length - before).toBe(2);
  expect(screenSheetRules().filter((rule) => rule instanceof CSSFontFaceRule)).toHaveLength(1);
  expect(screens.map((screen) => getComputedStyle(find(screen, "p")).color)).toEqual(["rgb(0, 128, 0)", "rgb(0, 128, 0)", "rgb(0, 0, 255)"]);
  const outside = document.createElement("p");
  document.body.append(outside);
  expect(getComputedStyle(outside).color).not.toBe("rgb(0, 128, 0)");
});

test("a shared sheet stays until the last screen that uses it is removed", async () => {
  const before = document.adoptedStyleSheets.length;
  const files = {
    "shared/theme.css": "p { color: rgb(0, 128, 0); }",
    "screens/a.html": '<link rel="stylesheet" href="../shared/theme.css"><p>A</p>',
    "screens/b.html": '<link rel="stylesheet" href="../shared/theme.css"><p>B</p>',
  };
  const [, second] = await mountScreens(files, ["screens/a.html", "screens/b.html"]);
  const [first, last] = mountedScreens.splice(0);
  first!.remove();
  expect(getComputedStyle(find(second!, "p")).color).toBe("rgb(0, 128, 0)");
  expect(document.adoptedStyleSheets.length - before).toBe(1);
  last!.remove();
  expect(document.adoptedStyleSheets).toHaveLength(before);
});

test("each screen keeps the order of its own stylesheets when screens link shared sheets in different orders", async () => {
  const screens = await mountScreens({
    "shared/red.css": "p { color: rgb(255, 0, 0); }",
    "shared/blue.css": "p { color: rgb(0, 0, 255); }",
    "screens/red-last.html": '<link rel="stylesheet" href="../shared/blue.css"><link rel="stylesheet" href="../shared/red.css"><p>A</p>',
    "screens/blue-last.html": '<link rel="stylesheet" href="../shared/red.css"><link rel="stylesheet" href="../shared/blue.css"><p>B</p>',
  }, ["screens/red-last.html", "screens/blue-last.html"]);
  expect(screens.map((screen) => getComputedStyle(find(screen, "p")).color)).toEqual(["rgb(255, 0, 0)", "rgb(0, 0, 255)"]);
});

test("decodes images off the main thread unless the design chooses how", async () => {
  const { screen } = await mountScreen({ "screens/home.html": '<img id="plain" alt=""><img id="sync" decoding="sync" alt="">' });
  expect(find(screen, "#plain").getAttribute("decoding")).toBe("async");
  expect(find(screen, "#sync").getAttribute("decoding")).toBe("sync");
});

test("carries the file problems that the design files report, and none otherwise", async () => {
  const { prepared } = await mountScreen({ "screens/home.html": "<p>Home</p>" });
  expect(prepared.fileProblems).toEqual([]);
  const { files } = memoryDesignFiles({ "screens/home.html": '<img src="gone.png">' });
  const reporting = { ...files, readScreen: (path: string) => ({ ...files.readScreen(path), problems: () => ["The export does not contain screens/gone.png."] }) };
  expect((await prepareScreen("screens/home.html", reporting)).fileProblems).toEqual(["The export does not contain screens/gone.png."]);
});

test("adopts the screen styles with the font installer of the design files", async () => {
  const installFonts = vi.fn(() => () => {});
  const { files } = memoryDesignFiles({ "screens/home.html": "<style>p { color: rgb(9, 8, 7); }</style><p>Home</p>" }, { installFonts });
  const prepared = await prepareScreen("screens/home.html", files);
  const host = document.createElement("div");
  document.body.append(host);
  mountedScreens.push(prepared.mount(host));
  expect(installFonts).toHaveBeenCalledOnce();
});
