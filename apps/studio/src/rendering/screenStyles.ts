import { designPathOf } from "../lib/designResourceUrl";
import { resolveCssUrls, type LinkResource } from "./resourceUrls";
import { rewriteSelector } from "./rewriteSelector";

export interface ScreenCss {
  /** Rules with document-wide names, such as `@font-face` and `@keyframes`. They cannot be scoped. */
  global: string[];
  scoped: string[];
}

export interface CssSource {
  text: string;
  baseUrl: URL;
  media?: string;
}

const maxImportDepth = 8;

export async function collectScreenCss(sources: CssSource[], link: LinkResource): Promise<ScreenCss> {
  const result: ScreenCss = { global: [], scoped: [] };
  for (const source of sources) {
    const css = await processStyleSheet(source.text, source.baseUrl, [source.baseUrl.href], link);
    addWithConditions(result, css, { media: source.media });
  }
  return result;
}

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
      addWithConditions(result, imported, {
        media: rule.media.mediaText,
        supports: rule.supportsText ?? undefined,
        layer: rule.layerName ?? undefined,
      });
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
  if (!canFollowImport(importChain, url.href)) {
    console.warn(`Access Design skipped a circular or too deep @import: ${url.href}`);
    return undefined;
  }
  const text = await fetchText(url);
  if (text === undefined) return undefined;
  return processStyleSheet(text, url, [...importChain, url.href], link);
}

/**
 * `importChain` holds the stylesheets from the top-level source down to the one
 * that has the `@import`. An import is not followed when it would make a cycle,
 * or when it would be more than `maxImportDepth` imports below the source.
 */
export function canFollowImport(importChain: readonly string[], href: string): boolean {
  return !importChain.includes(href) && importChain.length <= maxImportDepth;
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

export interface StyleSheetConditions {
  media?: string | undefined;
  supports?: string | undefined;
  layer?: string | undefined;
}

/**
 * Adds the rules of one stylesheet to `result` inside the conditions of that stylesheet.
 * Document-wide rules keep the conditions too, so that, for example, `@keyframes` from a
 * print stylesheet do not apply on screen, and layered `@keyframes` keep their layer priority.
 */
function addWithConditions(result: ScreenCss, css: ScreenCss, conditions: StyleSheetConditions): void {
  if (css.global.length > 0 && conditionPreludes(conditions).length > 0) {
    result.global.push(wrapInConditions(css.global, conditions));
  } else {
    result.global.push(...css.global);
  }
  result.scoped.push(wrapInConditions(css.scoped, conditions));
}

/** Wraps rules in the conditions of their stylesheet: `@media` outside, then `@supports`, then `@layer`. */
export function wrapInConditions(rules: string[], conditions: StyleSheetConditions): string {
  return conditionPreludes(conditions).reduceRight((text, prelude) => `${prelude} {\n${text}\n}`, rules.join("\n"));
}

function conditionPreludes(conditions: StyleSheetConditions): string[] {
  const preludes: string[] = [];
  if (conditions.media && conditions.media !== "all") preludes.push(`@media ${conditions.media}`);
  if (conditions.supports) preludes.push(`@supports (${conditions.supports})`);
  if (conditions.layer !== undefined) preludes.push(`@layer ${conditions.layer}`);
  return preludes;
}
