import { isLocalReference } from "@access-design/shared/resourceRules";
import { srcsetReferences } from "@access-design/shared/srcset";
/**
 * The rendered copy of a screen lives in the Studio document, so relative
 * references must be resolved against their own source file first.
 * Source files keep their relative references unchanged.
 */

export type LinkResource = (url: URL) => string;

const plainLink: LinkResource = (url) => url.href;

export function resolveReference(value: string, baseUrl: URL, link: LinkResource = plainLink): string {
  if (!isLocalReference(value)) return value;
  let url: URL;
  try {
    url = new URL(value.trim(), baseUrl);
  } catch {
    return value;
  }
  return link(url);
}

/**
 * Resolves `url("...")` tokens in CSS that the browser has serialized.
 * Serialized CSSOM text always uses double-quoted URL strings.
 */
export function resolveCssUrls(serializedCss: string, baseUrl: URL, link?: LinkResource): string {
  return serializedCss.replace(/url\(\s*"((?:[^"\\]|\\[\s\S])*)"\s*\)/g, (_match, quoted: string) => {
    return `url(${cssString(resolveReference(unescapeCss(quoted), baseUrl, link))})`;
  });
}

/**
 * Resolves `url()` tokens in a `style` attribute as the author wrote them.
 * An unquoted URL can hold escapes, but not an escaped newline.
 */
export function resolveInlineStyleUrls(styleText: string, baseUrl: URL, link?: LinkResource): string {
  const urlToken =
    /url\(\s*(?:"((?:[^"\\]|\\[\s\S])*)"|'((?:[^'\\]|\\[\s\S])*)'|((?:[^)"'\s\\]|\\(?:[0-9a-fA-F]{1,6}(?:\r\n|[ \t\n\r\f])?|[^\n\r\f]))*))\s*\)/g;
  return styleText.replace(urlToken, (_match, ...groups) => {
    const raw = String(groups[0] ?? groups[1] ?? groups[2] ?? "");
    return `url(${cssString(resolveReference(unescapeCss(raw), baseUrl, link))})`;
  });
}

export function resolveSrcset(srcset: string, baseUrl: URL, link?: LinkResource): string {
  let result = "";
  let offset = 0;
  for (const reference of srcsetReferences(srcset)) {
    result += srcset.slice(offset, reference.start) + resolveReference(reference.url, baseUrl, link);
    offset = reference.end;
  }
  return result + srcset.slice(offset);
}

export function cssString(value: string): string {
  return `"${value.replace(/[\\"]/g, (char) => `\\${char}`).replace(/\n/g, "\\a ")}"`;
}

/**
 * Follows "consume an escaped code point" in CSS Syntax Level 3. One CSS
 * whitespace after hex digits belongs to the escape, and an escaped newline
 * in a string is a line continuation.
 */
function unescapeCss(value: string): string {
  return value.replace(
    /\\(?:([0-9a-fA-F]{1,6})(?:\r\n|[ \t\n\r\f])?|\r\n|[\n\r\f]|([\s\S]))/g,
    (_match, hex: string | undefined, char: string | undefined) => {
      if (hex !== undefined) return escapedCodePoint(Number.parseInt(hex, 16));
      return char ?? "";
    },
  );
}

function escapedCodePoint(value: number): string {
  const isSurrogate = value >= 0xd800 && value <= 0xdfff;
  if (value === 0 || isSurrogate || value > 0x10ffff) return "\uFFFD";
  return String.fromCodePoint(value);
}
