import { chmod, mkdtemp, mkdir, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test as base } from "vitest";
import { validateDesignFolder } from "./validateDesignFolder.js";

const test = base.extend<{ designDir: string }>({
  designDir: async ({}, use) => {
    const dir = await mkdtemp(path.join(tmpdir(), "validate-folder-"));
    try {
      await mkdir(path.join(dir, "screens"));
      await use(dir);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  },
});

test("checks cyclic imports once, reports resource and size problems, and sorts diagnostics", async ({ onTestFinished }) => {
  const dir = await mkdtemp(path.join(tmpdir(), "validate-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  await mkdir(path.join(dir, "screens"));
  await writeFile(path.join(dir, "screens/a.html"), '<!doctype html><link rel="stylesheet" href="../a.css"><img src="missing.png">');
  await writeFile(path.join(dir, "a.css"), '@import "b.css"; body { width:-1px }');
  await writeFile(path.join(dir, "b.css"), '@import "a.css"; body { height:20cqh }');
  const report = await validateDesignFolder(dir);
  expect(report.screenCount).toBe(1);
  expect(report.stylesheetCount).toBe(2);
  expect(report.diagnostics.map(({ path, code }) => ({ path, code }))).toEqual([
    { path: "a.css", code: "invalid-css-size" },
    { path: "b.css", code: "viewport-relative-css-size" },
    { path: "screens/a.html", code: "missing-resource" },
  ]);
});

test("distinguishes an empty design folder from a missing screens directory", async ({ onTestFinished }) => {
  const dir = await mkdtemp(path.join(tmpdir(), "validate-empty-"));
  onTestFinished(() => rm(dir, { recursive: true, force: true }));
  expect((await validateDesignFolder(dir)).diagnostics).toMatchObject([{ code: "missing-screens-folder" }]);
  await mkdir(path.join(dir, "screens"));
  expect(await validateDesignFolder(dir)).toEqual({ screenCount: 0, stylesheetCount: 0, diagnostics: [] });
});

test("reports a screens path that is a file", async ({ designDir }) => {
  await rm(path.join(designDir, "screens"), { recursive: true });
  await writeFile(path.join(designDir, "screens"), "not a folder");
  expect((await validateDesignFolder(designDir)).diagnostics).toMatchObject([
    { path: "screens", severity: "error", code: "missing-screens-folder" },
  ]);
});

test("checks rendered HTML resources and ignores inert and remote references", async ({ designDir }) => {
  await writeFile(path.join(designDir, "screens/home.html"), `<!doctype html>
<link rel="stylesheet" href="missing.css"><link rel="icon" href="ignored.ico">
<script src="ignored.js"></script><template><img src="hidden.png"></template>
<img src="lost.png"><img srcset="https://example.com/photo.png 1x, photo@2x.png 2x">
<picture><source srcset="wide.webp"></picture>
<video poster="poster.jpg"><source src="clip.mp4"></video>
<div style="background-image: url(texture.png)"></div>
<svg><image href="chart.png"/><use href="icons.svg#star"/><use href="#local"/></svg>
<a href="next.html">Next</a><img src="data:image/png;base64,AAAA">`);

  const report = await validateDesignFolder(designDir);
  expect(report.screenCount).toBe(1);
  expect(report.diagnostics.map(({ code, path, line }) => ({ code, path, line }))).toEqual([
    { code: "missing-resource", path: "screens/home.html", line: 2 },
    { code: "missing-resource", path: "screens/home.html", line: 4 },
    { code: "missing-resource", path: "screens/home.html", line: 4 },
    { code: "missing-resource", path: "screens/home.html", line: 5 },
    { code: "missing-resource", path: "screens/home.html", line: 6 },
    { code: "missing-resource", path: "screens/home.html", line: 6 },
    { code: "missing-resource", path: "screens/home.html", line: 7 },
    { code: "missing-resource", path: "screens/home.html", line: 8 },
    { code: "missing-resource", path: "screens/home.html", line: 8 },
  ]);
  expect(report.diagnostics.map(({ message }) => message.match(/resolves to ([^,]+)/)?.[1])).toEqual([
    "screens/missing.css", "screens/lost.png", "screens/photo@2x.png", "screens/wide.webp",
    "screens/poster.jpg", "screens/clip.mp4", "screens/texture.png", "screens/chart.png", "screens/icons.svg",
  ]);
});

test("checks every attribute that Studio loads, on any rendered element, but not removed elements or navigation targets", async ({ designDir }) => {
  await writeFile(path.join(designDir, "screens/home.html"), `<!doctype html>
<body background="paper.png">
<table background="tile.png"><tr><td background="cell.png">Cell</td></tr></table>
<video><track src="captions.vtt"></video><input type="image" src="go.png"><div srcset="card.png 1x"></div>
<svg><feImage xlink:href="noise.png"/><linearGradient id="g" href="gradients.svg#base"/><a href="other.html"><text>Link</text></a></svg>
<iframe src="frame.html"></iframe><embed src="plugin.swf"><form action="send.html"></form>
<link rel="StyleSheet" href="cased.css"><link rel="stylesheet" disabled href="disabled.css">`);

  const report = await validateDesignFolder(designDir);
  expect(report.diagnostics.map(({ code, line }) => ({ code, line }))).toEqual([
    { code: "missing-resource", line: 2 },
    { code: "missing-resource", line: 3 },
    { code: "missing-resource", line: 3 },
    { code: "missing-resource", line: 4 },
    { code: "missing-resource", line: 4 },
    { code: "missing-resource", line: 4 },
    { code: "missing-resource", line: 5 },
    { code: "missing-resource", line: 5 },
    { code: "missing-resource", line: 7 },
  ]);
  expect(report.diagnostics.map(({ message }) => message.match(/^The (<[^>]+>) reference .* resolves to ([^,]+)/)?.slice(1).join(" "))).toEqual([
    "<body background> screens/paper.png",
    "<table background> screens/tile.png",
    "<td background> screens/cell.png",
    "<track src> screens/captions.vtt",
    "<input src> screens/go.png",
    "<div srcset> screens/card.png",
    "<feImage xlink:href> screens/noise.png",
    "<linearGradient href> screens/gradients.svg",
    "<link href> screens/cased.css",
  ]);
});

test("resolves shared, imported, and embedded CSS relative to each source and checks shared files once", async ({ designDir }) => {
  await mkdir(path.join(designDir, "shared"));
  const source = '<!doctype html><link rel="stylesheet" href="../shared/theme.css"><style>@import "../shared/base.css"; .hero { background: url(missing.png) }</style>';
  await writeFile(path.join(designDir, "screens/a.html"), source);
  await writeFile(path.join(designDir, "screens/b.html"), source);
  await writeFile(path.join(designDir, "shared/base.css"), "body { margin: 0 }");
  await writeFile(path.join(designDir, "shared/theme.css"), `@charset "utf-8";
@layer base, theme;
@import "fonts.css" layer(base);
@namespace svg url(http://www.w3.org/2000/svg);
.card { background: image-set("card.png" 1x, url(card@2x.png) 2x) }
.icon { mask: url(#mask); cursor: url(https://example.com/cursor.svg), auto }
@import "ignored-after-rules.css";`);
  await writeFile(path.join(designDir, "shared/fonts.css"), '@import "missing.css"; @font-face { font-family: Brand; src: url(brand.woff2) }');

  const report = await validateDesignFolder(designDir);
  expect(report.screenCount).toBe(2);
  expect(report.stylesheetCount).toBe(3);
  expect(report.diagnostics.map(({ path, code }) => ({ path, code }))).toEqual([
    { path: "screens/a.html", code: "missing-resource" },
    { path: "screens/b.html", code: "missing-resource" },
    { path: "shared/fonts.css", code: "missing-resource" },
    { path: "shared/fonts.css", code: "missing-resource" },
    { path: "shared/theme.css", code: "missing-resource" },
    { path: "shared/theme.css", code: "missing-resource" },
  ]);
  expect(report.diagnostics.map(({ message }) => message.match(/resolves to ([^,]+)/)?.[1])).toEqual([
    "screens/missing.png", "screens/missing.png", "shared/missing.css", "shared/brand.woff2",
    "shared/card.png", "shared/card@2x.png",
  ]);
});

test.skipIf(process.getuid?.() === 0)("reports unreadable screens and continues checking other screens", async ({ designDir }) => {
  const locked = path.join(designDir, "screens/locked.html");
  await writeFile(locked, "<!doctype html><title>Locked</title>");
  await writeFile(path.join(designDir, "screens/open.html"), '<!doctype html><meta name="access-design-width" content="wide">');
  try {
    await chmod(locked, 0o000);
    expect((await validateDesignFolder(designDir)).diagnostics).toMatchObject([
      { path: "screens/locked.html", code: "unreadable-path", message: "The file cannot be read (EACCES). Check its permissions." },
      { path: "screens/open.html", code: "invalid-dimension-metadata" },
    ]);
  } finally {
    await chmod(locked, 0o644);
  }
});

test("checks noscript stylesheets but ignores removed noscript images", async ({ designDir }) => {
  await writeFile(path.join(designDir, "screens/home.html"), `<!doctype html>
<html><head><noscript><link rel="stylesheet" href="../missing.css"></noscript></head>
<body><noscript><img src="../removed.png"></noscript></body></html>`);
  expect((await validateDesignFolder(designDir)).diagnostics).toEqual([
    expect.objectContaining({ path: "screens/home.html", line: 2, code: "missing-resource", message: expect.stringContaining("missing.css") }),
  ]);
});

test("locates invalid root inline sizes at the style attribute and ignores child sizes", async ({ designDir }) => {
  await writeFile(path.join(designDir, "screens/home.html"), `<!doctype html>
<html style="height: 844pxx"><body style="width: 390px"><div style="height: tall">Content</div></body></html>`);
  expect((await validateDesignFolder(designDir)).diagnostics).toEqual([
    expect.objectContaining({
      path: "screens/home.html", line: 2, column: 7, severity: "error", code: "invalid-css-size",
      message: expect.stringContaining('height "844pxx"'),
    }),
  ]);
});

test("checks screens through a screens link that resolves inside the design folder", async ({ designDir }) => {
  await rm(path.join(designDir, "screens"), { recursive: true });
  await mkdir(path.join(designDir, "drafts"));
  await writeFile(path.join(designDir, "drafts/home.html"), '<!doctype html><img src="missing.png">');
  await symlink("drafts", path.join(designDir, "screens"));
  expect(await validateDesignFolder(designDir)).toMatchObject({
    screenCount: 1,
    diagnostics: [{ path: "screens/home.html", code: "missing-resource" }],
  });
});

test("reports a screens link that resolves outside the design folder and reads no screens through it", async ({ designDir, onTestFinished }) => {
  const outside = await mkdtemp(path.join(tmpdir(), "validate-outside-"));
  onTestFinished(() => rm(outside, { recursive: true, force: true }));
  await writeFile(path.join(outside, "secret.html"), "<title>Secret</title>");
  await rm(path.join(designDir, "screens"), { recursive: true });
  await symlink(outside, path.join(designDir, "screens"));
  expect(await validateDesignFolder(designDir)).toEqual({
    screenCount: 0,
    stylesheetCount: 0,
    diagnostics: [{
      severity: "error",
      code: "screens-folder-outside-design-folder",
      path: "screens",
      message: expect.stringContaining("outside the design folder"),
    }],
  });
});

test("accepts a top-level file whose name starts with two dots", async ({ designDir }) => {
  await writeFile(path.join(designDir, "..x.css"), "body { margin: 0 }");
  await writeFile(path.join(designDir, "screens/home.html"), '<!doctype html><link rel="stylesheet" href="../..x.css">');
  expect(await validateDesignFolder(designDir)).toEqual({ screenCount: 1, stylesheetCount: 1, diagnostics: [] });
});

test("reports invalid, duplicate, and conflicting screen arrangement only within a page", async ({ designDir }) => {
  const write = (file: string, meta: string) =>
    writeFile(path.join(designDir, "screens", file), `<!doctype html>\n<title>Screen</title>\n${meta}`);
  await mkdir(path.join(designDir, "screens/flow/nested"), { recursive: true });
  await write("duplicate.html", '<meta name="access-design-row" content="1">\n<meta name="Access-Design-Row" content="1">');
  await write("invalid.html", '<meta name="access-design-column" content="2px">');
  await write("root.html", '<meta name="access-design-row" content="1">\n<meta name="access-design-column" content="1">');
  await write("flow/a.html", '<meta name="access-design-column" content="1">');
  await write("flow/b.html", '<meta name="access-design-row" content="0">\n<meta name="access-design-column" content="1">');
  await write("flow/c.html", '<meta name="access-design-row" content="-1">');
  await write("flow/nested/a.html", '<meta name="access-design-column" content="1">');

  const report = await validateDesignFolder(designDir);
  expect(report.diagnostics.map(({ severity, code, path, line }) => ({ severity, code, path, line }))).toStrictEqual([
    { severity: "error", code: "duplicate-arrangement-metadata", path: "screens/duplicate.html", line: 3 },
    { severity: "error", code: "conflicting-arrangement-cell", path: "screens/flow/a.html", line: 3 },
    { severity: "error", code: "conflicting-arrangement-cell", path: "screens/flow/b.html", line: 4 },
    { severity: "error", code: "invalid-arrangement-metadata", path: "screens/invalid.html", line: 3 },
  ]);
  expect(report.diagnostics[1]?.message).toBe(
    "Row 0, column 1 is declared by 2 screens: screens/flow/a.html, screens/flow/b.html. Give each screen its own cell.",
  );
  expect(report.diagnostics[3]?.message).toBe(
    'access-design-column has the value "2px". Use a whole number without units, such as "0" or "-1".',
  );
});

test("reports each unavailable screen link at its attribute and accepts available screen links", async ({ designDir }) => {
  await mkdir(path.join(designDir, "screens/flow"));
  await mkdir(path.join(designDir, "screens/other"));
  await writeFile(path.join(designDir, "screens/other/end.html"), "<!doctype html><title>End</title>");
  await writeFile(path.join(designDir, "screens/flow/next.html"), "<!doctype html><title>Next</title>");
  await writeFile(path.join(designDir, "theme.css"), "body { color: black }");
  await writeFile(path.join(designDir, "screens/flow/start.html"), `<!doctype html><title>Start</title>
<a href="missing.html">Plain link</a>
<div data-access-design-link="next.html#top">Next</div><div data-access-design-link="../other/end.html">End</div>
<button data-access-design-link="start.html">Same screen</button>
<button data-access-design-link="  ">Empty</button>
  <a href="next.html" data-access-design-link="https://example.com/">External</a>
<span data-access-design-link="../../theme.css">Theme</span>
<span data-access-design-link="nxt.html">Typo</span>`);

  const report = await validateDesignFolder(designDir);
  expect(report.diagnostics).toStrictEqual([
    {
      severity: "error",
      code: "invalid-screen-link",
      path: "screens/flow/start.html",
      line: 5,
      column: 9,
      message: "The screen link is empty. Write the path of a screen file, relative to this screen.",
    },
    {
      severity: "error",
      code: "invalid-screen-link",
      path: "screens/flow/start.html",
      line: 6,
      column: 23,
      message: 'The screen link "https://example.com/" is external. Write a relative path to a screen file, not a URL or an absolute path.',
    },
    {
      severity: "error",
      code: "invalid-screen-link",
      path: "screens/flow/start.html",
      line: 7,
      column: 7,
      message: 'The screen link "../../theme.css" is not a screen. Write a path to an HTML file inside screens/.',
    },
    {
      severity: "error",
      code: "invalid-screen-link",
      path: "screens/flow/start.html",
      line: 8,
      column: 7,
      message: 'The screen link "nxt.html" is missing: no screen has that path. Correct the path, relative to this screen, or add the screen.',
    },
  ]);
});
