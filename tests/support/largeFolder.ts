import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import type { DesignFiles } from "./designFolder.js";

const require = createRequire(import.meta.url);

/** Screens per page folder in the larger-folder fixture. */
export const screensPerPage = 15;

/** The page that holds every page folder, so Studio shows all screens on the page it opens. */
export const parentPage = "project";

/** The five ways a fixture screen gets its size, in turn. */
const sizeKinds = [
  { kind: "mobile metadata", meta: { width: 390, height: 844 } },
  { kind: "tablet metadata", meta: { width: 834, height: 1194 } },
  { kind: "desktop metadata", meta: { width: 1440, height: 900 } },
  { kind: "CSS size", bodyClass: "css-sized" },
  { kind: "fallback size" },
] as const;

const iconCount = 8;

export interface LargeFolder {
  files: DesignFiles;
  screenPaths: string[];
  pagePaths: string[];
  /** Totals that describe the fixture in measurement records. */
  description: {
    screens: number;
    pages: number;
    nestedPages: number;
    sizeKinds: string[];
    sharedStylesheets: number;
    fonts: number;
    images: number;
    htmlBytes: number;
    resourceBytes: number;
  };
}

/**
 * Builds a representative larger design folder: page folders in `parentPage`
 * (every fourth one nested in the one before), each with `screensPerPage` screens. Every screen
 * links a shared stylesheet that imports a token sheet with a local font, shows
 * four of eight shared SVG images, and has about 70 elements. Sizes cycle
 * through metadata, CSS, and fallback sizes.
 */
export async function largeDesignFolder(screenCount: number): Promise<LargeFolder> {
  const files: DesignFiles = {};
  const font = await readFile(require.resolve("@fontsource/pacifico/files/pacifico-latin-400-normal.woff2"));
  files["shared/fonts/display.woff2"] = font;
  files["shared/tokens.css"] = tokensCss("rgb(30, 60, 90)");
  files["shared/base.css"] = baseCss;
  for (let icon = 0; icon < iconCount; icon += 1) files[`shared/images/icon-${icon}.svg`] = iconSvg(icon);

  const pageCount = Math.ceil(screenCount / screensPerPage);
  const pagePaths: string[] = [];
  for (let page = 0; page < pageCount; page += 1) {
    const name = `area-${String(page).padStart(3, "0")}`;
    pagePaths.push(page % 4 === 3 && pagePaths.length > 0 ? `${pagePaths[pagePaths.length - 1]}/${name}` : `${parentPage}/${name}`);
  }

  const screenPaths: string[] = [];
  let htmlBytes = 0;
  for (let index = 0; index < screenCount; index += 1) {
    const pagePath = pagePaths[Math.floor(index / screensPerPage)] ?? "";
    const screenPath = `screens/${pagePath}/screen-${String(index).padStart(4, "0")}.html`;
    const depth = pagePath.split("/").length;
    const html = largeScreenHtml(index, `Screen ${index}`, "../".repeat(depth + 1));
    files[screenPath] = html;
    screenPaths.push(screenPath);
    htmlBytes += Buffer.byteLength(html);
  }

  const resourceBytes = Object.entries(files)
    .filter(([filePath]) => filePath.startsWith("shared/"))
    .reduce((total, [, contents]) => total + Buffer.byteLength(contents), 0);
  return {
    files,
    screenPaths,
    pagePaths,
    description: {
      screens: screenCount,
      pages: pageCount,
      nestedPages: pagePaths.filter((pagePath) => pagePath.split("/").length > 2).length,
      sizeKinds: sizeKinds.map((size) => size.kind),
      sharedStylesheets: 2,
      fonts: 1,
      images: iconCount,
      htmlBytes,
      resourceBytes,
    },
  };
}

/** One fixture screen. `heading` lets a test write a recognizable new version. */
export function largeScreenHtml(index: number, heading: string, root: string): string {
  const size = sizeKinds[index % sizeKinds.length]!;
  const meta =
    "meta" in size
      ? `<meta name="access-design-width" content="${size.meta.width}">\n  <meta name="access-design-height" content="${size.meta.height}">`
      : "";
  const bodyClass = "bodyClass" in size ? ` class="${size.bodyClass}"` : "";
  const items = Array.from(
    { length: 30 },
    (_, item) => `<li><span class="label">Item ${item + 1}</span> <span class="note">Detail for screen ${index}</span></li>`,
  ).join("\n      ");
  const icons = Array.from(
    { length: 4 },
    (_, icon) => `<img src="${root}shared/images/icon-${(index + icon) % iconCount}.svg" alt="" width="32" height="32">`,
  ).join("");
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Screen ${index}</title>
  ${meta}
  <link rel="stylesheet" href="${root}shared/base.css">
</head>
<body${bodyClass}>
  <header><strong class="brand">Common Ground</strong><nav>${icons}</nav></header>
  <main>
    <h1>${heading}</h1>
    <p class="lede">A representative screen with shared styles, a local font, and shared images.</p>
    <ul>
      ${items}
    </ul>
    <button type="button">Continue</button>
  </main>
</body>
</html>
`;
}

export function tokensCss(headingColor: string): string {
  return `@font-face {
  font-family: "Fixture Display";
  src: url("fonts/display.woff2") format("woff2");
}
:root { --heading: ${headingColor}; }
`;
}

const baseCss = `@import url("tokens.css");
body { margin: 0; font: 14px/1.4 system-ui, sans-serif; color: rgb(37, 62, 53); background: rgb(250, 251, 248); }
body.css-sized { width: 1280px; height: 800px; }
header { display: flex; justify-content: space-between; padding: 12px 20px; border-bottom: 1px solid rgb(220, 224, 220); }
.brand { font-family: "Fixture Display", cursive; font-size: 20px; }
main { padding: 20px; }
h1 { color: var(--heading); font-size: 28px; }
li { padding: 4px 0; }
.note { color: rgb(110, 120, 115); }
button { padding: 10px 16px; border-radius: 8px; border: 0; background: rgb(61, 86, 128); color: white; }
`;

function iconSvg(index: number): string {
  const hue = (index * 45) % 360;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="16" r="${8 + index}" fill="hsl(${hue} 60% 50%)"/></svg>`;
}
