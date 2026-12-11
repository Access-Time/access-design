import fixtureFont from "../../../../skills/access-design/example/.design/shared/fonts/pacifico-latin-400-normal.woff2?inline";
import { afterEach, expect, test } from "vitest";
import { installEmbeddedFonts } from "./embeddedFonts";
import type { ScreenCss } from "./screenStyles";
import { adoptScreenStyles, screenStylesAttribute, type AdoptedScreenStyles, type InstallFonts } from "./screenStyleSheets";

const adopted: AdoptedScreenStyles[] = [];
afterEach(() => {
  for (const styles of adopted.splice(0)) styles.release();
  document.body.replaceChildren();
});

const css = (color: string, global: string[] = []): ScreenCss => ({ global, scoped: [`p { color: ${color}; }`] });
const red = css("rgb(255, 0, 0)");
const blue = css("rgb(0, 0, 255)");
const green = css("rgb(0, 128, 0)");

/** Adopts the styles of a screen and gives the colour of a paragraph in it. */
function screen(sheets: ScreenCss[], installFonts?: InstallFonts): { styles: AdoptedScreenStyles; color: () => string } {
  const styles = adoptScreenStyles(sheets, installFonts);
  adopted.push(styles);
  const element = document.createElement("div");
  element.setAttribute(screenStylesAttribute, styles.keys);
  const paragraph = document.createElement("p");
  element.append(paragraph);
  document.body.append(element);
  return { styles, color: () => getComputedStyle(paragraph).color };
}

test("screens with the same sources share their sheets", () => {
  const before = document.adoptedStyleSheets.length;
  const first = screen([red, blue]);
  const second = screen([red, blue]);
  expect(second.styles.keys).toBe(first.styles.keys);
  expect(document.adoptedStyleSheets.length - before).toBe(2);
  expect([first.color(), second.color()]).toEqual(["rgb(0, 0, 255)", "rgb(0, 0, 255)"]);
});

test("skips sources with no rules", () => {
  const before = document.adoptedStyleSheets.length;
  const styles = screen([{ global: [], scoped: [" "] }, red]).styles;
  expect(styles.keys.split(" ")).toHaveLength(1);
  expect(document.adoptedStyleSheets.length - before).toBe(1);
});

test("keeps each screen's source order, and shares the copy that an order needs", () => {
  const before = document.adoptedStyleSheets.length;
  const tokensOnly = screen([red]);
  const later = Array.from({ length: 5 }, () => screen([green, red]));
  // The red sheet comes before green in the document, so the later screens need a red copy after green.
  // They all share that one copy.
  expect(document.adoptedStyleSheets.length - before).toBe(3);
  expect(new Set(later.map((item) => item.styles.keys)).size).toBe(1);
  expect(tokensOnly.color()).toBe("rgb(255, 0, 0)");
  expect(later.map((item) => item.color())).toEqual(Array(5).fill("rgb(255, 0, 0)"));
  const reversed = screen([red, green]);
  expect(reversed.color()).toBe("rgb(0, 128, 0)");
});

test("removes a sheet when its last screen releases it, and ignores a second release", () => {
  const before = document.adoptedStyleSheets.length;
  const first = screen([red]);
  const second = screen([red]);
  first.styles.release();
  first.styles.release();
  expect(second.color()).toBe("rgb(255, 0, 0)");
  expect(document.adoptedStyleSheets.length - before).toBe(1);
  second.styles.release();
  expect(document.adoptedStyleSheets).toHaveLength(before);
  // A later screen with the same source gets a new sheet.
  expect(screen([red]).color()).toBe("rgb(255, 0, 0)");
  expect(document.adoptedStyleSheets.length - before).toBe(1);
});

test("puts document-wide rules once for each shared sheet", () => {
  const withFont = css("rgb(1, 2, 3)", ['@font-face { font-family: Shared; src: local("Arial"); }']);
  screen([withFont]);
  screen([withFont]);
  const faces = document.adoptedStyleSheets.flatMap((sheet) => Array.from(sheet.cssRules)).filter((rule) => rule instanceof CSSFontFaceRule);
  expect(faces).toHaveLength(1);
});

test("registers one embedded font until the last screen using it is released", () => {
  const faceName = "SharedExportFont";
  const withFont = css("rgb(1, 2, 3)", [`@font-face { font-family: ${faceName}; src: url("${fixtureFont}"); }`]);
  const registeredFonts = () => [...document.fonts].filter((font) => font.family === faceName);
  const first = screen([withFont], installEmbeddedFonts);
  expect(registeredFonts()).toEqual([expect.objectContaining({ status: "loaded" })]);
  const second = screen([withFont], installEmbeddedFonts);
  expect(second.styles.keys).toBe(first.styles.keys);
  expect(registeredFonts()).toHaveLength(1);
  first.styles.release();
  expect(registeredFonts()).toHaveLength(1);
  second.styles.release();
  expect(registeredFonts()).toHaveLength(0);
});

test("a screen whose fonts are installed does not share an ordinary stylesheet with identical CSS", () => {
  const ordinary = screen([red]);
  const embedded = screen([red], installEmbeddedFonts);
  expect(embedded.styles.keys).not.toBe(ordinary.styles.keys);
  expect(embedded.color()).toBe(ordinary.color());
});
