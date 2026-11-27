import { html as htmlSpec, parse, type DefaultTreeAdapterMap } from "parse5";
import type { MetaTag } from "../design/screenMetadata.js";

type Element = DefaultTreeAdapterMap["element"];
type Node = DefaultTreeAdapterMap["node"];

/** A 1-based position in a source file. */
export interface SourcePosition {
  line: number;
  column: number;
}

export interface LocatedMetaTag extends MetaTag {
  position: SourcePosition | undefined;
}

/** One URL that the rendered screen loads, as written in the source. */
export interface ResourceReference {
  /** Describes where the URL is written, such as `<img src>`. */
  label: string;
  url: string;
  position: SourcePosition | undefined;
}

/** CSS written in the HTML file: a `<style>` element or a `style` attribute. */
export interface EmbeddedCss {
  kind: "style element" | "style attribute";
  text: string;
  /** Where the CSS text starts. For a `style` attribute, this is the attribute itself. */
  position: SourcePosition | undefined;
  /** For a `style` attribute: the element's local name. */
  element?: string;
}

/** The facts about one screen's HTML that validation checks. */
export interface ScreenDocument {
  /** Structurally a `ScreenHead`, with a position for each tag. */
  head: { title: string; meta: LocatedMetaTag[] };
  /** `<link rel="stylesheet">` references, in document order. */
  stylesheetLinks: ResourceReference[];
  /** `<style>` elements and `style` attributes. */
  embeddedCss: EmbeddedCss[];
  /** URLs in HTML attributes of rendered elements, other than stylesheet links. */
  references: ResourceReference[];
  /** True when the source has no standards-mode doctype. The viewer always renders in standards mode. */
  quirksMode: boolean;
}

/**
 * Elements that the viewer removes with their content before rendering.
 * Keep in sync with `removedElements` in src/viewer/rendering/prepareScreen.ts.
 */
const removedElements = new Set([
  "script",
  "noscript",
  "iframe",
  "frame",
  "frameset",
  "object",
  "embed",
  "portal",
  "base",
  "meta",
  "link",
  "style",
]);

/** HTML attributes that load a resource when the element renders. */
const htmlResourceAttributes: Readonly<Record<string, readonly string[]>> = {
  img: ["src", "srcset"],
  source: ["src", "srcset"],
  video: ["src", "poster"],
  audio: ["src"],
  track: ["src"],
};

/** SVG elements whose `href` (or `xlink:href`) loads a resource. */
const svgResourceElements = new Set(["image", "use", "feImage"]);

/**
 * Parses a screen with a spec-compliant HTML parser, so validation reads the
 * same tree as the viewer's `DOMParser`. `DOMParser` documents have scripting
 * disabled, so `<noscript>` content is parsed as elements here too.
 */
export function readScreenDocument(source: string): ScreenDocument {
  const document = parse(source, { sourceCodeLocationInfo: true, scriptingEnabled: false });
  const result: ScreenDocument = {
    head: { title: "", meta: [] },
    stylesheetLinks: [],
    embeddedCss: [],
    references: [],
    quirksMode: document.mode !== htmlSpec.DOCUMENT_MODE.NO_QUIRKS,
  };
  let title: string | undefined;

  // `childNodes` of a <template> are empty in parse5; its content is a separate
  // fragment. Walking `childNodes` therefore skips template content, as
  // `querySelectorAll` and `document.title` do in the viewer.
  const visit = (node: Node, rendered: boolean): void => {
    if (!("tagName" in node)) {
      if ("childNodes" in node) for (const child of node.childNodes) visit(child, rendered);
      return;
    }
    const isHtml = node.namespaceURI === htmlSpec.NS.HTML;
    // The viewer reads every <link> and <style> before it removes elements, so
    // they count even inside removed elements such as <noscript>.
    if (isHtml) {
      if (node.tagName === "title" && title === undefined) title = childText(node);
      const name = attribute(node, "name");
      if (node.tagName === "meta" && name !== undefined) {
        result.head.meta.push({ name, content: attribute(node, "content") ?? null, position: elementPosition(node) });
      }
      if (node.tagName === "link") readStylesheetLink(node, result.stylesheetLinks);
      if (node.tagName === "style") {
        const text = node.childNodes[0];
        result.embeddedCss.push({
          kind: "style element",
          text: childText(node),
          position: text?.sourceCodeLocation
            ? { line: text.sourceCodeLocation.startLine, column: text.sourceCodeLocation.startCol }
            : undefined,
        });
      }
    }
    const stillRendered = rendered && !removedElements.has(node.tagName);
    if (stillRendered) readRenderedAttributes(node, isHtml, result);
    for (const child of node.childNodes) visit(child, stillRendered);
  };
  visit(document, true);

  result.head.title = title ?? "";
  return result;
}

/** Mirrors the viewer: `rel` has `stylesheet` but not `alternate`, no `disabled`, and a non-empty `href`. */
function readStylesheetLink(link: Element, links: ResourceReference[]): void {
  const rel = (attribute(link, "rel") ?? "").toLowerCase().split(/[\t\n\f\r ]+/);
  const href = attribute(link, "href");
  if (!rel.includes("stylesheet") || rel.includes("alternate") || hasAttribute(link, "disabled")) return;
  if (href === undefined || href.trim() === "") return;
  links.push({ label: "<link href>", url: href, position: attributePosition(link, "href") });
}

function readRenderedAttributes(element: Element, isHtml: boolean, result: ScreenDocument): void {
  const style = attribute(element, "style");
  if (style !== undefined) {
    result.embeddedCss.push({
      kind: "style attribute",
      text: style,
      position: attributePosition(element, "style"),
      element: element.tagName,
    });
  }

  if (isHtml) {
    const names = [...(htmlResourceAttributes[element.tagName] ?? [])];
    if (element.tagName === "input" && attribute(element, "type")?.trim().toLowerCase() === "image") names.push("src");
    for (const name of names) {
      const value = attribute(element, name);
      if (value === undefined) continue;
      const label = `<${element.tagName} ${name}>`;
      const position = attributePosition(element, name);
      const urls = name === "srcset" ? srcsetUrls(value) : [value];
      for (const url of urls) result.references.push({ label, url, position });
    }
    return;
  }

  if (element.namespaceURI === htmlSpec.NS.SVG && svgResourceElements.has(element.tagName)) {
    for (const attr of element.attrs) {
      const isHref = attr.name === "href" && (attr.namespace === undefined || attr.namespace === htmlSpec.NS.XLINK);
      if (!isHref) continue;
      const name = attr.prefix ? `${attr.prefix}:${attr.name}` : attr.name;
      result.references.push({
        label: `<${element.tagName} ${name}>`,
        url: attr.value,
        position: attributePosition(element, name),
      });
    }
  }
}

/**
 * Splits a `srcset` value into its URLs, following the HTML candidate grammar:
 * a URL runs to the next whitespace, and descriptors run to the next comma.
 */
export function srcsetUrls(srcset: string): string[] {
  const urls: string[] = [];
  let index = 0;
  while (index < srcset.length) {
    while (index < srcset.length && /[\t\n\f\r ,]/.test(srcset.charAt(index))) index++;
    if (index >= srcset.length) break;
    let end = index;
    while (end < srcset.length && !/[\t\n\f\r ]/.test(srcset.charAt(end))) end++;
    let url = srcset.slice(index, end);
    index = end;
    if (url.endsWith(",")) {
      url = url.replace(/,+$/, "");
    } else {
      let depth = 0;
      while (index < srcset.length) {
        const char = srcset.charAt(index);
        if (char === "(") depth++;
        else if (char === ")") depth = Math.max(0, depth - 1);
        else if (char === "," && depth === 0) break;
        index++;
      }
    }
    if (url !== "") urls.push(url);
  }
  return urls;
}

function attribute(element: Element, name: string): string | undefined {
  return element.attrs.find((attr) => attr.name === name && attr.namespace === undefined)?.value;
}

function hasAttribute(element: Element, name: string): boolean {
  return attribute(element, name) !== undefined;
}

function childText(element: Element): string {
  return element.childNodes.map((child) => (child.nodeName === "#text" && "value" in child ? child.value : "")).join("");
}

function elementPosition(element: Element): SourcePosition | undefined {
  const location = element.sourceCodeLocation;
  return location ? { line: location.startLine, column: location.startCol } : undefined;
}

function attributePosition(element: Element, name: string): SourcePosition | undefined {
  const location = element.sourceCodeLocation?.attrs?.[name];
  return location ? { line: location.startLine, column: location.startCol } : elementPosition(element);
}
