/**
 * The rendered copy of a screen lives in the viewer document, so relative
 * references must be resolved against their own source file first.
 * Source files keep their relative references unchanged.
 */

/**
 * Receives each resolved reference that the rendered copy loads, such as an
 * image, a font, or a stylesheet. It returns the URL to write into the copy.
 * The renderer uses it to record the files that a screen depends on.
 */
export type LinkResource = (url: URL) => string;

const plainLink: LinkResource = (url) => url.href;

/** Resolves a reference against its source file. Fragments and inline data stay as written. */
export function resolveReference(value: string, baseUrl: URL, link: LinkResource = plainLink): string {
  const trimmed = value.trim();
  if (trimmed === "" || trimmed.startsWith("#") || /^(data|blob|about):/i.test(trimmed)) return value;
  let url: URL;
  try {
    url = new URL(trimmed, baseUrl);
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
  return serializedCss.replace(/url\(\s*"((?:[^"\\]|\\.)*)"\s*\)/g, (_match, quoted: string) => {
    return `url(${cssString(resolveReference(unescapeCss(quoted), baseUrl, link))})`;
  });
}

/** Resolves `url(...)` tokens in an authored `style` attribute, in any quoting form. */
export function resolveInlineStyleUrls(styleText: string, baseUrl: URL, link?: LinkResource): string {
  return styleText.replace(/url\(\s*(?:"((?:[^"\\]|\\.)*)"|'((?:[^'\\]|\\.)*)'|([^)"'\s]*))\s*\)/g, (_match, ...groups) => {
    const raw = String(groups[0] ?? groups[1] ?? groups[2] ?? "");
    return `url(${cssString(resolveReference(unescapeCss(raw), baseUrl, link))})`;
  });
}

/** Resolves each URL in a `srcset` value and keeps its descriptor. */
export function resolveSrcset(srcset: string, baseUrl: URL, link?: LinkResource): string {
  return srcset
    .split(",")
    .map((candidate) => {
      const match = /^(\s*)(\S+)(.*)$/s.exec(candidate);
      if (!match) return candidate;
      const [, leading = "", url = "", descriptor = ""] = match;
      return `${leading}${resolveReference(url, baseUrl, link)}${descriptor}`;
    })
    .join(",");
}

export function cssString(value: string): string {
  return `"${value.replace(/[\\"]/g, (char) => `\\${char}`).replace(/\n/g, "\\a ")}"`;
}

function unescapeCss(value: string): string {
  return value.replace(/\\([0-9a-fA-F]{1,6}\s?|[\s\S])/g, (_match, escaped: string) => {
    const hex = escaped.trim();
    if (/^[0-9a-fA-F]{1,6}$/.test(hex)) return String.fromCodePoint(Number.parseInt(hex, 16));
    return escaped;
  });
}
