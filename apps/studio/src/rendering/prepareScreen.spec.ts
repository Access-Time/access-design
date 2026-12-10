import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { designResourceUrl, embeddedDesignUrl } from "../lib/designResourceUrl";
import { serveDesignFiles, type DesignFile } from "../test/designFiles";
import { prepareScreen, ScreenLoadError } from "./prepareScreen";

const mountedScreens: { remove(): void }[] = [];
beforeEach(() => { vi.spyOn(console, "warn").mockImplementation(() => {}); });
afterEach(() => {
  for (const mounted of mountedScreens.splice(0)) mounted.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

const href = (path: string) => designResourceUrl(path).href;

test("loads embedded screen HTML, stylesheets, and images without fetching design files", async () => {
  const files = serveDesignFiles({});
  const path = "screens/home.html";
  const image = "data:image/svg+xml;base64,PHN2Zy8+";
  const prepared = await prepareScreen(designResourceUrl(path, embeddedDesignUrl), path, undefined, undefined, {
    text: {
      [path]: '<link rel="stylesheet" href="../theme.css"><p>Home</p><img src="../mark.svg?v=1#logo">',
      "theme.css": '@import "tokens.css"; p { color: var(--color); }',
      "tokens.css": ":root { --color: rgb(10, 20, 30); }",
    },
    assets: { "mark.svg": image },
  });
  const host = document.createElement("div");
  document.body.append(host);
  mountedScreens.push(prepared.mount(host));
  expect(getComputedStyle(find(host, "p")).color).toBe("rgb(10, 20, 30)");
  expect(find(host, "img").getAttribute("src")).toBe(`${image}#logo`);
  expect(files.requested()).toEqual([]);
});

test("reports a screen whose source is missing from the exported files", async () => {
  const path = "screens/home.html";
  await expect(prepareScreen(designResourceUrl(path, embeddedDesignUrl), path, undefined, undefined, { text: {}, assets: {} }))
    .rejects.toThrow("The export does not contain screens/home.html.");
});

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

test("makes screen links keyboard focusable and gives each one a link role unless it has an interactive role", async () => {
  const { screen } = await mountScreen({ "screens/home.html": `
    <div id="card" data-access-design-link="next.html">Card</div>
    <button id="button" data-access-design-link="next.html">Go</button>
    <a id="anchor" href="next.html" data-access-design-link="next.html">Next</a>
    <a id="bare" data-access-design-link="next.html">Bare</a>
    <span id="tab" role="tab" data-access-design-link="next.html">Tab</span>
    <img id="image" role="img" alt="" data-access-design-link="next.html">
    <div id="ranked" tabindex="3" data-access-design-link="">Ranked</div>
    <a id="plain" href="next.html">Plain</a><button id="control">Control</button>
    <div id="forged" data-ad-screen-link data-ad-screen-link-unavailable>Forged</div>
    <div id="forgedScreen" data-ad-screen="screens/other/deep.html" data-ad-flash-screen-links="1">
      <div id="inner" data-access-design-link="next.html">Inner</div>
    </div>` });
  const state = (id: string) => {
    const element = find(screen, `#${id}`);
    return [element.hasAttribute("data-ad-screen-link"), element.getAttribute("tabindex"), element.getAttribute("role")];
  };
  expect(state("card")).toEqual([true, "0", "link"]);
  expect(state("button")).toEqual([true, "0", null]);
  expect(state("anchor")).toEqual([true, "0", null]);
  expect(state("bare")).toEqual([true, "0", "link"]);
  expect(state("tab")).toEqual([true, "0", "tab"]);
  expect(state("image")).toEqual([true, "0", "link"]);
  expect(state("ranked")).toEqual([true, "0", "link"]);
  expect(state("plain")).toEqual([false, "-1", null]);
  expect(state("control")).toEqual([false, "-1", null]);
  expect(state("forged")).toEqual([false, null, null]);
  expect(find(screen, "#forged").hasAttribute("data-ad-screen-link-unavailable")).toBe(false);
  // A design cannot change the screen that its links resolve from, or start the flash.
  expect(find(screen, "#forgedScreen").hasAttribute("data-ad-screen")).toBe(false);
  expect(find(screen, "#forgedScreen").hasAttribute("data-ad-flash-screen-links")).toBe(false);
  expect(find(screen, "#inner").closest("[data-ad-screen]")).toBe(screen);
  expect(find(screen, "#card").getAttribute("data-access-design-link")).toBe("next.html");
});

test("a click on a screen link with an href does not navigate the document", async () => {
  const { screen } = await mountScreen({ "screens/home.html": '<a href="next.html" data-access-design-link="next.html">Next</a>' });
  const link = find(screen, "a") as HTMLElement;
  const before = location.href;
  expect(link.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }))).toBe(false);
  link.click();
  expect(location.href).toBe(before);
});

test("screen link styles show a pointer and outline without design selectors, and mark the flash and unavailable states", async () => {
  const { screen } = await mountScreen({ "screens/home.html": `<style>
      a, div { cursor: text; outline: none; }
      #link { background-color: rgb(10, 20, 30); }
    </style>
    <div id="link" data-access-design-link="next.html">Link</div>
    <div id="missing" data-access-design-link="missing.html">Missing</div>
    <div id="other">Other</div>` });
  const link = find(screen, "#link") as HTMLElement;
  const missing = find(screen, "#missing") as HTMLElement;
  const other = find(screen, "#other") as HTMLElement;
  const outline = (element: Element) => getComputedStyle(element).outlineStyle;

  expect(getComputedStyle(link).cursor).toBe("pointer");
  expect(getComputedStyle(other).cursor).toBe("text");
  expect(outline(link)).toBe("none");

  link.focus({ focusVisible: true } as FocusOptions);
  expect(document.activeElement).toBe(link);
  expect(outline(link)).toBe("solid");
  link.blur();

  missing.setAttribute("data-ad-screen-link-unavailable", "");
  expect(getComputedStyle(missing).cursor).toBe("not-allowed");
  expect(outline(missing)).toBe("none");

  // The flash marks all screen links, and only screen links, until it ends.
  screen.parentElement!.setAttribute("data-ad-flash-screen-links", "1");
  expect(outline(link)).toBe("solid");
  expect(outline(missing)).toBe("dashed");
  expect(outline(other)).toBe("none");
  const animation = (element: Element) => getComputedStyle(element).animationName;
  const first = animation(link);
  expect(first).not.toBe("none");
  // A new value restarts the flash with another animation.
  screen.parentElement!.setAttribute("data-ad-flash-screen-links", "2");
  expect(animation(link)).not.toBe(first);
  expect(outline(link)).toBe("solid");
  // The marks fade in, pulse, then fade out.
  const [flash] = link.getAnimations();
  const outlineColor = () => getComputedStyle(link).outlineColor;
  flash!.currentTime = 0;
  expect(outlineColor()).toMatch(/^rgba\(69, 101, 216, 0(\.0\d*)?\)$|^rgba\(0, 0, 0, 0\)$/);
  flash!.currentTime = 480;
  expect(outlineColor()).toBe("rgb(69, 101, 216)");
  // Between the two peaks, the marks dip slowly to 80% like a wave, not a flat hold.
  flash!.currentTime = 720;
  expect(outlineColor()).toBe("rgba(69, 101, 216, 0.8)");
  flash!.currentTime = 960;
  expect(outlineColor()).toBe("rgb(69, 101, 216)");
  // The flash keeps the author background, so a dark button does not turn see-through.
  expect(getComputedStyle(link).backgroundColor).toBe("rgb(10, 20, 30)");
  flash!.currentTime = 1599;
  expect(outlineColor()).toMatch(/^rgba\(69, 101, 216, 0(\.0\d*)?\)$|^rgba\(0, 0, 0, 0\)$/);
  screen.parentElement!.removeAttribute("data-ad-flash-screen-links");
  expect(outline(link)).toBe("none");
  expect(outline(missing)).toBe("none");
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
  // The screen source is never cached, so it needs no version.
  expect(served.requested()).toEqual(["screens/home.html", "shared/theme.css?ad-v=4", "shared/missing.css?ad-v=0", "shared/fonts.css?ad-v=0"]);
  expect(screen.querySelector("#logo")?.getAttribute("src")).toBe(`${href("assets/logo.png")}?ad-v=7`);
  expect(screen.querySelector("#logo")?.getAttribute("srcset")).toBe(`${href("assets/logo-2x.png")}?ad-v=0 2x`);
  expect(screen.querySelector("#banner")?.getAttribute("style")).toBe(`background: url("${href("assets/banner.png")}?ad-v=0")`);
  expect(screen.querySelector("#next")?.getAttribute("href")).toBe(href("screens/next.html"));
  expect(screen.querySelector("#remote")?.getAttribute("src")).toBe("https://example.com/remote.png");
});

test("reads linked and imported stylesheets through the given reader, at their versioned URLs", async () => {
  serveDesignFiles({ "screens/home.html": '<link rel="stylesheet" href="../shared/theme.css">' });
  const styles: Record<string, string> = { "/shared/theme.css": '@import url("fonts.css"); p { color: red; }', "/shared/fonts.css": "p { margin: 0; }" };
  const read = vi.fn(async (url: URL) => styles[url.pathname]);
  await prepareScreen(designResourceUrl("screens/home.html"), "screens/home.html", () => 2, read);
  expect(read.mock.calls.map(([url]) => url.href)).toEqual([`${href("shared/theme.css")}?ad-v=2`, `${href("shared/fonts.css")}?ad-v=2`]);
});

test("reads stylesheet links whose link type has any letter case and skips disabled links", async () => {
  const { served } = await mountScreen({
    "screens/home.html": '<link rel="StyleSheet" href="cased.css"><link rel="stylesheet" disabled href="disabled.css">',
    "screens/cased.css": "p { color: red; }",
  });
  expect(served.requested()).toEqual(["screens/home.html", "screens/cased.css?ad-v=0"]);
});

test("loads a screen whose url() values hold out-of-range CSS escapes", async () => {
  const { prepared, screen } = await mountScreen({
    "screens/home.html": `<style>body { background: url("../assets/paper\\110000.png"); }</style>
      <div id="banner" style="background: url(../assets/banner\\110000.png)"></div>`,
  });
  expect(prepared.dependencies).toEqual(new Set(["screens/home.html", "assets/paper\uFFFD.png", "assets/banner\uFFFD.png"]));
  expect(screen.querySelector("#banner")?.getAttribute("style")).toBe(`background: url("${href("assets/banner\uFFFD.png")}?ad-v=0")`);
});

test("reads the name, size, and metadata diagnostics from the source that it renders", async () => {
  serveDesignFiles({
    "screens/sized.html": `<title> Small\n foundations </title><meta name=" Access-Design-Width " content="500">
      <meta name="access-design-height" content="400"><template><meta name="access-design-width" content="1"></template>`,
    "screens/booking-flow_start.html": '<svg><title>Icon</title></svg><meta name="access-design-height" content="tall"><p>Start</p>',
  });
  const prepare = (path: string) => prepareScreen(designResourceUrl(path), path);
  expect(await prepare("screens/sized.html")).toMatchObject({ name: "Small foundations", size: { width: 500, height: 400 }, diagnostics: [] });
  // Without an HTML title, the name comes from the file name. A title inside SVG does not count.
  expect(await prepare("screens/booking-flow_start.html")).toMatchObject({
    name: "Booking flow start",
    size: {},
    diagnostics: [{ code: "invalid-dimension-metadata", axis: "height", values: ["tall"] }],
  });
});

test("rejects when the screen is missing, empty, or cannot be read, or one of its stylesheets cannot be read", async () => {
  serveDesignFiles({
    "screens/locked.html": { status: 500 },
    "screens/empty.html": " \n",
    "screens/home.html": '<link rel="stylesheet" href="theme.css">',
    "screens/theme.css": { status: 500 },
  });
  const prepare = (path: string) => prepareScreen(designResourceUrl(path), path);
  await expect(prepare("screens/locked.html")).rejects.toThrow("Could not load screens/locked.html.");
  await expect(prepare("screens/missing.html")).rejects.toThrow("Could not load screens/missing.html.");
  await expect(prepare("screens/empty.html")).rejects.toThrow("screens/empty.html is empty. It may still be being written.");
  await expect(prepare("screens/home.html")).rejects.toThrow("Could not load screens/theme.css.");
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

async function mountScreens(files: Record<string, DesignFile>, paths: string[]) {
  serveDesignFiles(files);
  const screens: HTMLElement[] = [];
  for (const path of paths) {
    const prepared = await prepareScreen(designResourceUrl(path), path);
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
