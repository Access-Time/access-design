import { designPathOf } from "../lib/screenSourceUrl";
import { resolveCssUrls, type LinkResource } from "./resourceUrls";
import { rewriteSelector } from "./rewriteSelector";

/** CSS collected from one screen, split by where it must live in the viewer document. */
export interface ScreenCss {
  /** Rules with document-wide names, such as `@font-face` and `@keyframes`. They cannot be scoped. */
  global: string[];
  /** Rules that must apply only inside the screen. */
  scoped: string[];
}

export interface CssSource {
  text: string;
  /** URL that relative references in `text` resolve against. */
  baseUrl: URL;
  /** Media query from the `media` attribute of `<link>` or `<style>`, if any. */
  media?: string;
}

const maxImportDepth = 8;

/**
 * Parses and rewrites screen CSS. Linked `@import` sheets are fetched and
 * inlined in order. Every `@import` and `url()` reference passes through `link`.
 */
export async function collectScreenCss(sources: CssSource[], link: LinkResource): Promise<ScreenCss> {
  const result: ScreenCss = { global: [], scoped: [] };
  for (const source of sources) {
    const css = await processStyleSheet(source.text, source.baseUrl, [source.baseUrl.href], link);
    result.global.push(...css.global);
    result.scoped.push(wrapScoped(css.scoped, { media: source.media }));
  }
  return result;
}

/** Builds the stylesheet text for one screen. Scoped rules match only below `screenSelector`. */
export function buildScreenStyleSheet(css: ScreenCss, screenSelector: string): string {
  return `${css.global.join("\n")}\n@scope (${screenSelector}) {\n${css.scoped.join("\n")}\n}\n`;
}

async function processStyleSheet(
  text: string,
  baseUrl: URL,
  importChain: string[],
  link: LinkResource,
): Promise<ScreenCss> {
  const result: ScreenCss = { global: [], scoped: [] };
  for (const rule of Array.from(parseCss(text).cssRules)) {
    if (rule instanceof CSSImportRule) {
      const imported = await importStyleSheet(rule, baseUrl, importChain, link);
      if (!imported) continue;
      result.global.push(...imported.global);
      result.scoped.push(
        wrapScoped(imported.scoped, {
          media: rule.media.mediaText,
          supports: rule.supportsText ?? undefined,
          layer: rule.layerName ?? undefined,
        }),
      );
    } else if (isDocumentWideRule(rule)) {
      result.global.push(resolveCssUrls(rule.cssText, baseUrl, link));
    } else {
      rewriteSelectors(rule);
      result.scoped.push(resolveCssUrls(rule.cssText, baseUrl, link));
    }
  }
  return result;
}

async function importStyleSheet(
  rule: CSSImportRule,
  baseUrl: URL,
  importChain: string[],
  link: LinkResource,
): Promise<ScreenCss | undefined> {
  const url = new URL(link(new URL(rule.href, baseUrl)));
  if (importChain.includes(url.href) || importChain.length > maxImportDepth) {
    console.warn(`Access Design skipped a circular or too deep @import: ${url.href}`);
    return undefined;
  }
  const text = await fetchText(url);
  if (text === undefined) return undefined;
  return processStyleSheet(text, url, [...importChain, url.href], link);
}

/**
 * Fetches a design-folder file as text. A file that does not exist gives
 * `undefined`, so a missing stylesheet is skipped, as a browser skips it.
 * Any other failure throws: the file exists but could not be read, perhaps
 * during a save, so the caller keeps what it showed before.
 */
export async function fetchText(url: URL): Promise<string | undefined> {
  const name = designPathOf(url) ?? url.href;
  let response: Response;
  let text: string;
  try {
    response = await fetch(url);
    text = await response.text();
  } catch (error) {
    throw new Error(`Could not load ${name}.`, { cause: error });
  }
  if (response.status === 404) {
    console.warn(`Access Design could not find ${url.href}`);
    return undefined;
  }
  if (!response.ok) throw new Error(`Could not load ${name}.`, { cause: `HTTP ${response.status}` });
  return text;
}

/** Parses CSS with the browser's own parser, in an inert document that loads nothing. */
function parseCss(text: string): CSSStyleSheet {
  const parserDocument = document.implementation.createHTMLDocument("");
  const style = parserDocument.createElement("style");
  style.textContent = text;
  parserDocument.head.append(style);
  if (!style.sheet) throw new Error("The browser did not create a stylesheet for screen CSS.");
  return style.sheet;
}

/** Rules whose names or effects are document-wide. Their names can collide between screens. */
function isDocumentWideRule(rule: CSSRule): boolean {
  return (
    rule instanceof CSSFontFaceRule ||
    rule instanceof CSSKeyframesRule ||
    rule instanceof CSSLayerStatementRule ||
    rule instanceof CSSPropertyRule ||
    rule instanceof CSSCounterStyleRule ||
    rule instanceof CSSFontFeatureValuesRule ||
    rule instanceof CSSPageRule ||
    rule instanceof CSSNamespaceRule
  );
}

function rewriteSelectors(rule: CSSRule): void {
  if (rule instanceof CSSStyleRule) rule.selectorText = rewriteSelector(rule.selectorText);
  if ("cssRules" in rule && rule.cssRules instanceof CSSRuleList) {
    for (const child of Array.from(rule.cssRules)) rewriteSelectors(child);
  }
}

interface Conditions {
  media?: string | undefined;
  supports?: string | undefined;
  layer?: string | undefined;
}

function wrapScoped(rules: string[], conditions: Conditions): string {
  let text = rules.join("\n");
  if (conditions.layer !== undefined) text = `@layer ${conditions.layer} {\n${text}\n}`;
  if (conditions.supports) text = `@supports (${conditions.supports}) {\n${text}\n}`;
  if (conditions.media && conditions.media !== "all") text = `@media ${conditions.media} {\n${text}\n}`;
  return text;
}
