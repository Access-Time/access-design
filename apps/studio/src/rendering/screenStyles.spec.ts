import { afterEach, beforeEach, expect, onTestFinished, test, vi } from "vitest";
import { designResourceUrl } from "../lib/designResourceUrl";
import { serveDesignFiles } from "../test/designFiles";
import { buildScreenStyleSheet, canFollowImport, collectScreenCss, fetchText, wrapInConditions, type CssSource, type ScreenCss } from "./screenStyles";

let warn: ReturnType<typeof vi.spyOn>;
beforeEach(() => { warn = vi.spyOn(console, "warn").mockImplementation(() => {}); });
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

const url = designResourceUrl("shared/theme.css");
const href = (path: string) => designResourceUrl(path).href;
const plainLink = (resource: URL) => resource.href;
const source = (text: string, path = "shared/theme.css", media?: string): CssSource => ({ text, baseUrl: designResourceUrl(path), media });

/** The stylesheets of one screen as one list of rules, in order. */
async function collect(...args: Parameters<typeof collectScreenCss>): Promise<ScreenCss> {
  const sheets = await collectScreenCss(...args);
  return { global: sheets.flatMap((sheet) => sheet.global), scoped: sheets.flatMap((sheet) => sheet.scoped) };
}

test("loads stylesheet text and skips only missing files", async () => {
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(new Response("body {}"))
    .mockResolvedValueOnce(new Response("missing", { status: 404 }))
    .mockResolvedValueOnce(new Response("denied", { status: 403 })));
  expect(await fetchText(url)).toBe("body {}");
  expect(await fetchText(url)).toBeUndefined();
  await expect(fetchText(url)).rejects.toMatchObject({ message: "Could not load shared/theme.css.", cause: "HTTP 403" });
});

test("tries again after network errors, then reports the last one with the source path", async () => {
  vi.useFakeTimers();
  onTestFinished(() => { vi.useRealTimers(); });
  const network = new TypeError("Failed to fetch");
  const fetcher = vi.fn().mockRejectedValueOnce(new TypeError("refused")).mockResolvedValueOnce(new Response("body {}")).mockRejectedValue(network);
  vi.stubGlobal("fetch", fetcher);
  const recovered = fetchText(url);
  await vi.runAllTimersAsync();
  expect(await recovered).toBe("body {}");
  const failed = expect(fetchText(url)).rejects.toMatchObject({ message: "Could not load shared/theme.css.", cause: network });
  await vi.runAllTimersAsync();
  await failed;
  expect(fetcher).toHaveBeenCalledTimes(6);
});

test("reports response-body failures with the source path and cause", async () => {
  const body = new Error("truncated");
  vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce({ text: () => Promise.reject(body) }));
  await expect(fetchText(url)).rejects.toMatchObject({ message: "Could not load shared/theme.css.", cause: body });
});

test("wraps rules in media, then supports, then layer conditions", () => {
  const rules = [".a { color: red; }", ".b { color: blue; }"];
  expect(wrapInConditions(rules, {})).toBe(".a { color: red; }\n.b { color: blue; }");
  expect(wrapInConditions(rules, { media: "all" })).toBe(".a { color: red; }\n.b { color: blue; }");
  expect(wrapInConditions(rules, { media: "print" })).toBe("@media print {\n.a { color: red; }\n.b { color: blue; }\n}");
  expect(wrapInConditions([".a { color: red; }"], { media: "screen and (min-width: 600px)", supports: "display: grid", layer: "base" }))
    .toBe("@media screen and (min-width: 600px) {\n@supports (display: grid) {\n@layer base {\n.a { color: red; }\n}\n}\n}");
});

test("keeps an anonymous layer and ignores empty media and supports conditions", () => {
  const wrapped = wrapInConditions([".a { color: red; }"], { media: "", supports: "", layer: "" });
  expect(wrapped).toBe("@layer  {\n.a { color: red; }\n}");
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(wrapped);
  const layer = sheet.cssRules[0];
  expect(layer).toBeInstanceOf(CSSLayerBlockRule);
  expect((layer as CSSLayerBlockRule).name).toBe("");
});

test("builds one stylesheet with document-wide rules outside the screen scope", () => {
  const text = buildScreenStyleSheet(
    { global: ["@keyframes spin { to { rotate: 1turn; } }"], scoped: [".a { color: red; }", "@media print {\n.b { color: blue; }\n}"] },
    '[data-ad-screen="screens/a.html"]',
  );
  expect(text).toBe('@keyframes spin { to { rotate: 1turn; } }\n@scope ([data-ad-screen="screens/a.html"]) {\n.a { color: red; }\n@media print {\n.b { color: blue; }\n}\n}\n');
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(text);
  expect(Array.from(sheet.cssRules, (rule) => rule.constructor.name)).toEqual(["CSSKeyframesRule", "CSSScopeRule"]);
  expect((sheet.cssRules[1] as CSSScopeRule).start).toBe('[data-ad-screen="screens/a.html"]');
});

test("follows an import unless it closes a cycle or goes deeper than eight imports", () => {
  const chain = (length: number) => Array.from({ length }, (_, index) => `level-${index}.css`);
  expect(canFollowImport(["theme.css"], "fonts.css")).toBe(true);
  expect(canFollowImport(["theme.css"], "theme.css")).toBe(false);
  expect(canFollowImport(["theme.css", "fonts.css"], "theme.css")).toBe(false);
  expect(canFollowImport(chain(8), "level-8.css")).toBe(true);
  expect(canFollowImport(chain(9), "level-9.css")).toBe(false);
});

test("separates document-wide rules, rewrites root selectors, and resolves URLs against each stylesheet", async () => {
  const css = await collect([source(`
    @font-face { font-family: Brand; src: url("../fonts/brand.woff2"); }
    @keyframes spin { to { rotate: 1turn; } }
    html > body .card { background: url("img/bg.png"); }
    :root { color: red; }
  `)], plainLink);
  expect(css.global).toHaveLength(2);
  expect(css.global[0]).toMatch(/^@font-face/);
  expect(css.global[0]).toContain(`url("${href("fonts/brand.woff2")}")`);
  expect(css.global[1]).toMatch(/^@keyframes spin/);
  expect(css.scoped).toHaveLength(1);
  expect(css.scoped[0]).toContain(`ad-html > ad-body .card { background: url("${href("shared/img/bg.png")}"); }`);
  expect(css.scoped[0]).toContain("[data-ad-root] { color: red; }");
});

test("gives one stylesheet for each source, in source order", async () => {
  const sheets = await collectScreenCss([source("@keyframes spin { to { rotate: 1turn; } } .a { color: red; }"), source(".b { color: blue; }", "screens/home.html")], plainLink);
  expect(sheets).toEqual([
    { global: ["@keyframes spin { \n  100% { rotate: 1turn; }\n}"], scoped: [".a { color: red; }"] },
    { global: [], scoped: [".b { color: blue; }"] },
  ]);
});

test("wraps a linked stylesheet in its media condition", async () => {
  const css = await collect([source(".a { color: red; }", "shared/print.css", "print"), source(".b { color: blue; }")], plainLink);
  expect(css.scoped).toEqual(["@media print {\n.a { color: red; }\n}", ".b { color: blue; }"]);
});

test("inlines imports with their media, supports, and layer conditions, including nested imports", async () => {
  serveDesignFiles({
    "shared/print.css": ".print { color: red; }",
    "shared/grid.css": ".grid { display: grid; }",
    "shared/base.css": "@import url(\"nested/inner.css\") supports(display: flex); .base { color: blue; }",
    "shared/nested/inner.css": ".inner { background: url(\"inner.png\"); }",
  });
  const css = await collect([source(`
    @import url("print.css") print;
    @import url("grid.css") supports(display: grid);
    @import url("base.css") layer(base) screen;
    .own { color: green; }
  `)], plainLink);
  expect(css.scoped).toEqual([[
    "@media print {\n.print { color: red; }\n}",
    "@supports (display: grid) {\n.grid { display: grid; }\n}",
    `@media screen {\n@layer base {\n@supports (display: flex) {\n.inner { background: url("${href("shared/nested/inner.png")}"); }\n}\n.base { color: blue; }\n}\n}`,
    ".own { color: green; }",
  ].join("\n")]);
});

test("reads linked and imported stylesheets through the given reader", async () => {
  const read = vi.fn(async (resource: URL) => resource.pathname.endsWith("fonts.css") ? ".fonts { color: red; }" : undefined);
  const css = await collect([source('@import url("fonts.css"); @import url("missing.css"); .a { color: blue; }')], plainLink, read);
  expect(read.mock.calls.map(([resource]) => resource.href)).toEqual([href("shared/fonts.css"), href("shared/missing.css")]);
  expect(css.scoped.join("\n")).toContain(".fonts { color: red; }");
});

test("passes every imported URL through the link function", async () => {
  const files = serveDesignFiles({ "shared/fonts.css": ".fonts { color: red; }" });
  const linked: string[] = [];
  const versioned = (resource: URL) => { linked.push(resource.href); return `${resource.href}?ad-v=3`; };
  await collect([source('@import url("fonts.css"); .a { background: url("a.png"); }')], versioned);
  expect(linked).toEqual([href("shared/fonts.css"), href("shared/a.png")]);
  expect(files.requested()).toEqual(["shared/fonts.css?ad-v=3"]);
});

test("skips circular imports and keeps each stylesheet once", async () => {
  const files = serveDesignFiles({
    "shared/a.css": '@import url("b.css"); .a { color: red; }',
    "shared/b.css": '@import url("a.css"); @import url("b.css"); .b { color: blue; }',
  });
  const css = await collect([source('@import url("a.css"); .top { color: green; }')], plainLink);
  expect(css.scoped).toEqual([".b { color: blue; }\n.a { color: red; }\n.top { color: green; }"]);
  expect(files.requested()).toEqual(["shared/a.css", "shared/b.css"]);
  expect(warn).toHaveBeenCalledWith(`Access Design skipped a circular or too deep @import: ${href("shared/a.css")}`);
  expect(warn).toHaveBeenCalledWith(`Access Design skipped a circular or too deep @import: ${href("shared/b.css")}`);
});

test("follows eight levels of imports and skips the ninth", async () => {
  const levels: Record<string, string> = {};
  for (let level = 1; level <= 10; level += 1) levels[`shared/level-${level}.css`] = `@import url("level-${level + 1}.css"); .level-${level} { order: ${level}; }`;
  const files = serveDesignFiles(levels);
  const css = await collect([source('@import url("level-1.css");')], plainLink);
  const included = Array.from(css.scoped.join("").matchAll(/\.level-(\d+)/g), (match) => Number(match[1]));
  expect(included).toEqual([8, 7, 6, 5, 4, 3, 2, 1]);
  expect(files.requested()).toHaveLength(8);
  expect(warn).toHaveBeenCalledWith(`Access Design skipped a circular or too deep @import: ${href("shared/level-9.css")}`);
});

test("skips a missing import and keeps the other rules", async () => {
  serveDesignFiles({});
  const css = await collect([source('@import url("missing.css"); .a { color: red; }')], plainLink);
  expect(css).toEqual({ global: [], scoped: [".a { color: red; }"] });
  expect(warn).toHaveBeenCalledWith(`Access Design could not find ${href("shared/missing.css")}`);
});

test("rejects when an imported stylesheet exists but cannot be read", async () => {
  serveDesignFiles({ "shared/locked.css": { status: 500 } });
  await expect(collect([source('@import url("locked.css");')], plainLink)).rejects.toThrow("Could not load shared/locked.css.");
});

/** Applies the screen stylesheet to an element in a screen, as Studio does, and reports what applies to it. */
function applyScreenCss(css: ScreenCss, animation: string) {
  const screen = document.createElement("div");
  screen.dataset.testScreen = "";
  const element = document.createElement("div");
  element.style.animation = animation;
  screen.append(element);
  document.body.append(screen);
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(buildScreenStyleSheet(css, "[data-test-screen]"));
  document.adoptedStyleSheets = [sheet];
  onTestFinished(() => { document.adoptedStyleSheets = []; screen.remove(); });
  return {
    animations: () => element.getAnimations().map((running) => (running as CSSAnimation).animationName).sort(),
    finalOpacity: (name: string) => {
      const running = element.getAnimations().find((candidate) => (candidate as CSSAnimation).animationName === name);
      return (running?.effect as KeyframeEffect | undefined)?.getKeyframes().at(-1)?.opacity;
    },
    fonts: () => Array.from(document.fonts, (font) => font.family).sort(),
  };
}

test("keeps the media condition of a linked stylesheet on its keyframes and font faces", async () => {
  const css = await collect([
    source("@font-face { font-family: Print; src: local(\"Arial\"); } @keyframes print-fade { to { opacity: 0.2; } }", "shared/print.css", "print"),
    source("@font-face { font-family: Screen; src: local(\"Arial\"); } @keyframes screen-fade { to { opacity: 0.4; } }", "shared/screen.css", "screen"),
    source("@keyframes any-fade { to { opacity: 0.6; } }", "shared/all.css", "all"),
  ], plainLink);
  expect(css.global).toEqual([
    "@media print {\n@font-face { font-family: Print; src: local(\"Arial\"); }\n@keyframes print-fade { \n  100% { opacity: 0.2; }\n}\n}",
    "@media screen {\n@font-face { font-family: Screen; src: local(\"Arial\"); }\n@keyframes screen-fade { \n  100% { opacity: 0.4; }\n}\n}",
    "@keyframes any-fade { \n  100% { opacity: 0.6; }\n}",
  ]);
  const applied = applyScreenCss(css, "print-fade 9s, screen-fade 9s, any-fade 9s");
  expect(applied.animations()).toEqual(["any-fade", "screen-fade"]);
  expect(applied.fonts()).toEqual(["Screen"]);
});

test("keeps the media, supports, and layer conditions of an import on its document-wide rules", async () => {
  serveDesignFiles({
    "shared/print.css": "@keyframes print-fade { to { opacity: 0.1; } } @font-face { font-family: Print; src: local(\"Arial\"); }",
    "shared/no-grid.css": "@keyframes no-grid-fade { to { opacity: 0.2; } }",
    "shared/grid.css": "@keyframes grid-fade { to { opacity: 0.3; } }",
    "shared/high.css": "@keyframes fade { to { opacity: 0.4; } }",
    "shared/low.css": "@keyframes fade { to { opacity: 0.5; } }",
    "shared/plain.css": "@font-face { font-family: Plain; src: local(\"Arial\"); }",
  });
  const css = await collect([source(`
    @layer low, high;
    @import url("print.css") print;
    @import url("no-grid.css") supports(not (display: grid));
    @import url("grid.css") supports(display: grid);
    @import url("high.css") layer(high);
    @import url("low.css") layer(low);
    @import url("plain.css") all;
  `)], plainLink);
  expect(css.global).toEqual([
    "@layer low, high;",
    "@media print {\n@keyframes print-fade { \n  100% { opacity: 0.1; }\n}\n@font-face { font-family: Print; src: local(\"Arial\"); }\n}",
    "@supports (not (display: grid)) {\n@keyframes no-grid-fade { \n  100% { opacity: 0.2; }\n}\n}",
    "@supports (display: grid) {\n@keyframes grid-fade { \n  100% { opacity: 0.3; }\n}\n}",
    "@layer high {\n@keyframes fade { \n  100% { opacity: 0.4; }\n}\n}",
    "@layer low {\n@keyframes fade { \n  100% { opacity: 0.5; }\n}\n}",
    "@font-face { font-family: Plain; src: local(\"Arial\"); }",
  ]);
  const applied = applyScreenCss(css, "print-fade 9s, no-grid-fade 9s, grid-fade 9s, fade 9s");
  expect(applied.animations()).toEqual(["fade", "grid-fade"]);
  // In a browser, the keyframes of the higher-priority layer win, even when a lower layer comes later.
  expect(applied.finalOpacity("fade")).toBe("0.4");
  expect(applied.fonts()).toEqual(["Plain"]);
});

test("combines the conditions of nested imports with the outer import outside", async () => {
  serveDesignFiles({
    "shared/outer.css": '@import url("inner.css") layer(inner) supports(display: grid) print; @keyframes outer-fade { to { opacity: 0.3; } }',
    "shared/inner.css": "@layer tokens; @keyframes inner-fade { to { opacity: 0.2; } }",
  });
  const css = await collect([source('@import url("outer.css") layer(outer) screen;')], plainLink);
  expect(css.global).toEqual([[
    "@media screen {\n@layer outer {",
    "@media print {\n@supports (display: grid) {\n@layer inner {",
    "@layer tokens;\n@keyframes inner-fade { \n  100% { opacity: 0.2; }\n}",
    "}\n}\n}",
    "@keyframes outer-fade { \n  100% { opacity: 0.3; }\n}",
    "}\n}",
  ].join("\n")]);
  const applied = applyScreenCss(css, "inner-fade 9s, outer-fade 9s");
  expect(applied.animations()).toEqual(["outer-fade"]);
});
