import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import type { DesignFiles } from "./designFolder.js";

const require = createRequire(import.meta.url);

/** Pacifico (SIL OFL 1.1), used because its metrics differ clearly from fallback fonts. */
async function fixtureFont(): Promise<Buffer> {
  return readFile(require.resolve("@fontsource/pacifico/files/pacifico-latin-400-normal.woff2"));
}

export const sampleScreenPath = "screens/booking/home.html";
export const sampleScreenTitle = "Fixture home";
export const sampleScreenSize = { width: 390, height: 844 };

/** Screen colours. Each is distinctive so leaks into Studio are easy to detect. */
export const sampleColors = {
  text: "rgb(37, 62, 53)",
  background: "rgb(250, 251, 248)",
  accent: "rgb(61, 86, 128)",
  leak: "rgb(255, 0, 0)",
};

const homeHtml = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>${sampleScreenTitle}</title>
  <meta name="access-design-width" content="${sampleScreenSize.width}">
  <meta name="access-design-height" content="${sampleScreenSize.height}">
  <link rel="stylesheet" href="../../shared/theme.css">
  <script>window.__screenScriptRan = true;</script>
</head>
<body>
  <!-- Source comments belong to the author and stay in the file. -->
  <header><strong>Common Ground</strong></header>
  <main>
    <img class="mark" src="../../images/mark.svg" alt="Common Ground mark">
    <h1>Find your rhythm</h1>
    <p class="lede">A good desk and a quiet corner.</p>
    <figure><figcaption>Screen caption</figcaption></figure>
    <a class="away" href="elsewhere.html">See elsewhere</a>
    <form action="submitted.html" method="get">
      <label><input type="checkbox" name="agree"> Agree</label>
      <input type="text" name="note" value="Keep">
      <button type="submit" class="primary">Choose this space</button>
    </form>
    <button type="button" class="handler" onclick="window.__inlineHandlerRan = true">Inline handler</button>
  </main>
</body>
</html>
`;

// Imported by the theme, so @import resolution and its relative URLs are exercised.
const tokensCss = `@font-face {
  font-family: "Fixture Script";
  src: url("../fonts/fixture-script.woff2") format("woff2");
}
:root { --accent: ${sampleColors.accent}; }
`;

// The rules are deliberately broad. Isolation means they reach only this screen.
const themeCss = `@import url("tokens.css");
* { box-sizing: border-box; }
html { color: ${sampleColors.text}; }
/* No font-size here: the screen must inherit the browser default, not Studio's. */
body { margin: 0; background: ${sampleColors.background}; font-family: "Fixture Script", serif; line-height: 1.5; }
div, span, figure, figcaption, main, button { outline: 3px solid ${sampleColors.leak}; }
header { padding: 18px 24px; border-bottom: 1px solid #dce3d9; }
main { padding: 24px; background: url("../images/mark.svg") no-repeat right 12px top 12px; }
h1 { font-size: 1.875rem; line-height: 1.1; margin: 8px 0 12px; }
.lede { font-size: 0.875em; }
.mark { display: block; }
button { font: inherit; background: var(--accent); color: white; border: 0; border-radius: 7px; padding: 12px; }
.primary { display: block; width: 100%; margin-top: 16px; }
`;

const markSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="30" height="20" viewBox="0 0 30 20"><rect width="30" height="20" rx="4" fill="#52765a"/></svg>`;

/** A registry file with conflicting values, like the one the prototype used. Studio must ignore it. */
const decoyRegistry = JSON.stringify({
  frames: [{ file: sampleScreenPath, name: "Registry name", width: 999, height: 111, x: 500, y: 500 }],
});

export async function sampleDesignFiles(): Promise<DesignFiles> {
  return {
    [sampleScreenPath]: homeHtml,
    "shared/theme.css": themeCss,
    "shared/tokens.css": tokensCss,
    "images/mark.svg": markSvg,
    "fonts/fixture-script.woff2": await fixtureFont(),
    "registry.json": decoyRegistry,
  };
}
