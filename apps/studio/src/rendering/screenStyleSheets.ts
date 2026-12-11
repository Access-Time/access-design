import { buildScreenStyleSheet, type ScreenCss } from "./screenStyles";

/** Holds the keys of the shared stylesheets that apply to a screen element. */
export const screenStylesAttribute = "data-ad-styles";

export interface AdoptedScreenStyles {
  /** The value for `screenStylesAttribute` on the screen element. */
  keys: string;
  release(): void;
}

interface SharedSheet {
  key: string;
  text: string;
  sheet: CSSStyleSheet;
  users: number;
  installFonts: InstallFonts | undefined;
  releaseFonts?: () => void;
}

/** Registers the fonts of a sheet another way than by URL. Returns the function that removes them. */
export type InstallFonts = (sheet: CSSStyleSheet) => () => void;

/** The adopted sheets of each source text, in document order. */
const sheetsByText = new Map<string, SharedSheet[]>();
let nextKey = 0;

/**
 * Adopts the stylesheets of one screen. Screens that use a source with the same
 * CSS share one constructed sheet, scoped to every screen whose
 * `screenStylesAttribute` holds its key. So each unique stylesheet is matched
 * once, and its `@font-face` and `@keyframes` rules appear once.
 *
 * A screen's sheets must come in its own source order in the document. When
 * the sheet of a source comes too early, the screen uses a later copy of it,
 * or adds one. Later screens with the same order share that copy. Only
 * screens whose fonts `installFonts` registers in the same way share a sheet.
 */
export function adoptScreenStyles(sources: readonly ScreenCss[], installFonts?: InstallFonts): AdoptedScreenStyles {
  const adopted = document.adoptedStyleSheets;
  const added: SharedSheet[] = [];
  const positionOf = (entry: SharedSheet): number => {
    const index = adopted.indexOf(entry.sheet);
    return index === -1 ? adopted.length + added.indexOf(entry) : index;
  };
  const used: SharedSheet[] = [];
  let lastPosition = -1;
  for (const css of sources) {
    if (css.global.every(isEmpty) && css.scoped.every(isEmpty)) continue;
    const text = `${css.global.join("\n")}\n\0\n${css.scoped.join("\n")}`;
    const copies = sheetsByText.get(text) ?? [];
    let entry = copies.find((copy) => copy.installFonts === installFonts && positionOf(copy) > lastPosition);
    if (!entry) {
      entry = createSheet(css, text, installFonts);
      added.push(entry);
    }
    lastPosition = positionOf(entry);
    used.push(entry);
  }
  if (added.length > 0) document.adoptedStyleSheets = [...adopted, ...added.map((entry) => entry.sheet)];
  for (const entry of added) sheetsByText.set(entry.text, [...(sheetsByText.get(entry.text) ?? []), entry]);
  for (const entry of used) entry.users += 1;

  let released = false;
  return {
    keys: used.map((entry) => entry.key).join(" "),
    release() {
      if (released) return;
      released = true;
      const unused = new Set<CSSStyleSheet>();
      for (const entry of used) {
        entry.users -= 1;
        if (entry.users > 0) continue;
        entry.releaseFonts?.();
        unused.add(entry.sheet);
        const remaining = (sheetsByText.get(entry.text) ?? []).filter((copy) => copy !== entry);
        if (remaining.length > 0) sheetsByText.set(entry.text, remaining);
        else sheetsByText.delete(entry.text);
      }
      if (unused.size > 0) document.adoptedStyleSheets = document.adoptedStyleSheets.filter((sheet) => !unused.has(sheet));
    },
  };
}

function createSheet(css: ScreenCss, text: string, installFonts: InstallFonts | undefined): SharedSheet {
  const key = `s${(nextKey += 1)}`;
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(buildScreenStyleSheet(css, `[${screenStylesAttribute}~="${key}"]`));
  const releaseFonts = installFonts?.(sheet);
  return { key, text, sheet, users: 0, installFonts, releaseFonts };
}

function isEmpty(text: string): boolean {
  return text.trim() === "";
}
