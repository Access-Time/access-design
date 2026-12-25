/**
 * Notion's HTML block can display inline images but blocks font URLs. Use the
 * bytes already in the export to register each font without a URL request.
 */
export function installEmbeddedFonts(sheet: CSSStyleSheet): () => void {
  const releases: (() => void)[] = [];
  installRules(sheet, [], releases);
  return () => releases.forEach((release) => release());
}

type RuleGroup = CSSStyleSheet | CSSGroupingRule;

function installRules(group: RuleGroup, media: readonly MediaQueryList[], releases: (() => void)[]): void {
  const registered: number[] = [];
  for (const [index, rule] of Array.from(group.cssRules).entries()) {
    if (rule instanceof CSSFontFaceRule) {
      const font = readEmbeddedFont(rule.style);
      if (font) {
        registered.push(index);
        releases.push(installFont(font, media));
      }
    } else if (rule instanceof CSSMediaRule) {
      installRules(rule, [...media, matchMedia(rule.conditionText)], releases);
    } else if (rule instanceof CSSGroupingRule && (!(rule instanceof CSSSupportsRule) || CSS.supports(rule.conditionText))) {
      installRules(rule, media, releases);
    }
  }
  for (const index of registered.reverse()) group.deleteRule(index);
}

function installFont(font: FontFace, media: readonly MediaQueryList[]): () => void {
  const update = (): void => {
    if (media.every((query) => query.matches)) document.fonts.add(font);
    else document.fonts.delete(font);
  };
  update();
  for (const query of media) query.addEventListener("change", update);
  return () => {
    for (const query of media) query.removeEventListener("change", update);
    document.fonts.delete(font);
  };
}

const fontDescriptors = {
  "font-style": "style",
  "font-weight": "weight",
  "font-stretch": "stretch",
  "unicode-range": "unicodeRange",
  "font-feature-settings": "featureSettings",
  "font-variation-settings": "variationSettings",
  "ascent-override": "ascentOverride",
  "descent-override": "descentOverride",
  "line-gap-override": "lineGapOverride",
} satisfies Record<string, keyof FontFaceDescriptors>;

function readEmbeddedFont(style: CSSStyleDeclaration): FontFace | undefined {
  const family = plainFamilyName(style.getPropertyValue("font-family"));
  if (family === "") return undefined;
  const descriptors: FontFaceDescriptors = {};
  for (const [property, descriptor] of Object.entries(fontDescriptors)) {
    const value = style.getPropertyValue(property);
    if (value !== "") descriptors[descriptor] = value;
  }

  const sources = style.getPropertyValue("src").matchAll(/url\("data:[^",]*;base64,([a-z0-9+/=]+)"\)/gi);
  for (const [, source] of sources) {
    if (source === undefined) continue;
    const font = decodeFont(family, source, descriptors);
    if (!font) continue;
    if (font.status === "loaded") return font;
    // The browser rejected an unsupported or invalid binary. Try the next source.
    void font.loaded.catch(() => {});
  }
  return undefined;
}

/**
 * The stylesheet serializes a family name with a space or an escape as a CSS
 * string. `FontFace` keeps quotes and escapes as part of the name, so no rule
 * that refers to the family would match it.
 */
function plainFamilyName(serialized: string): string {
  const value = /^"(.*)"$/s.exec(serialized)?.[1] ?? serialized;
  return value.replace(/\\(?:([0-9a-f]{1,6})[ \t\n\r\f]?|([\s\S]))/gi, (_, hex: string | undefined, char: string) =>
    hex === undefined ? char : codePoint(Number.parseInt(hex, 16)),
  );
}

function codePoint(value: number): string {
  const valid = value > 0 && value <= 0x10ffff && (value < 0xd800 || value > 0xdfff);
  return String.fromCodePoint(valid ? value : 0xfffd);
}

function decodeFont(family: string, source: string, descriptors: FontFaceDescriptors): FontFace | undefined {
  try {
    const bytes = Uint8Array.from(atob(source), (char) => char.charCodeAt(0));
    return new FontFace(family, bytes, descriptors);
  } catch {
    return undefined;
  }
}
