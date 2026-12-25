import fixtureFont from "../../../../skills/access-design/example/.design/shared/fonts/pacifico-latin-400-normal.woff2?inline";
import { expect, test } from "vitest";
import { installEmbeddedFonts } from "./embeddedFonts";

test("registers local font bytes with the stylesheet descriptors and releases the face", () => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    @media screen {
      @font-face {
        font-family: ExportFixture; src: url("data:font/woff2;base64,bad"), url("${fixtureFont}");
        font-style: italic; font-weight: 600; unicode-range: U+0-FF;
      }
    }
    @media print {
      @font-face { font-family: ExportPrint; src: url("${fixtureFont}"); }
    }
  `);
  const fonts = () => [...document.fonts].filter((font) => font.family.startsWith("Export"));
  const release = installEmbeddedFonts(sheet);
  try {
    expect(fonts()).toHaveLength(1);
    expect(fonts()[0]).toMatchObject({ family: "ExportFixture", status: "loaded", style: "italic", weight: "600" });
  } finally {
    release();
  }
  expect(fonts()).toHaveLength(0);
});

test("registers family names that the stylesheet serializes with quotes or escapes by their plain value", () => {
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(`
    @font-face { font-family: "Export Quoted Two"; src: url("${fixtureFont}"); }
    @font-face { font-family: Export   Bare   Words; src: url("${fixtureFont}"); }
    @font-face { font-family: "Export \\"Inner\\" \\\\ Slash"; src: url("${fixtureFont}"); }
    @font-face { font-family: Export\\31 Hex\\ Space; src: url("${fixtureFont}"); }
    @font-face { font-family: "Export\\9 Tab"; src: url("${fixtureFont}"); }
  `);
  const families = () =>
    [...document.fonts]
      .map((font) => font.family)
      .filter((family) => family.includes("Export"))
      .sort();
  const release = installEmbeddedFonts(sheet);
  try {
    expect(families()).toEqual([
      "Export\tTab",
      'Export "Inner" \\ Slash',
      "Export Bare Words",
      "Export Quoted Two",
      "Export1Hex Space",
    ]);
  } finally {
    release();
  }
  expect(families()).toEqual([]);
});
