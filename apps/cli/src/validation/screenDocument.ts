import { srcsetReferences } from "@access-design/shared/srcset";
import { html as htmlSpec, parse, type DefaultTreeAdapterMap } from "parse5";
import { removedElementNames } from "@access-design/shared/removedElements";
import { attributeAction, isStylesheetLink } from "@access-design/shared/resourceRules";
import { screenLinkAttribute } from "@access-design/shared/screenLinks";
import type { MetaTag } from "@access-design/shared/screenMetadata";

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

export interface ResourceReference {
  /** Describes where the URL is written, such as `<img src>`. */
  label: string;
  url: string;
  position: SourcePosition | undefined;
}

export interface EmbeddedCss {
  kind: "style element" | "style attribute";
  text: string;
  /** Where the CSS text starts. For a `style` attribute, this is the attribute itself. */
  position: SourcePosition | undefined;
  /** For a `style` attribute: the element's local name. */
  element?: string;
}

export interface LocatedScreenLink {
  /** The raw `data-access-design-link` value. */
  value: string;
  position: SourcePosition | undefined;
}

export interface ScreenDocument {
  head: { title: string; meta: LocatedMetaTag[] };
  /** `<link rel="stylesheet">` references, in document order. */
  stylesheetLinks: ResourceReference[];
  /** `<style>` elements and `style` attributes. */
  embeddedCss: EmbeddedCss[];
  /** URLs in HTML attributes of rendered elements, other than stylesheet links. */
  references: ResourceReference[];
  /** Screen links of rendered elements, in document order. */
  screenLinks: LocatedScreenLink[];
  /** True when the source has no standards-mode doctype. Studio always renders in standards mode. */
  quirksMode: boolean;
}

const removedElements = new Set(removedElementNames);

/** DOMParser disables scripting. Disable it here too so noscript parses into the same tree. */
export function readScreenDocument(source: string): ScreenDocument {
  const document = parse(source, { sourceCodeLocationInfo: true, scriptingEnabled: false });
  const result: ScreenDocument = {
    head: { title: "", meta: [] },
    stylesheetLinks: [],
    embeddedCss: [],
    references: [],
    screenLinks: [],
    quirksMode: document.mode !== htmlSpec.DOCUMENT_MODE.NO_QUIRKS,
  };
  let title: string | undefined;

  // `childNodes` of a <template> are empty in parse5; its content is a separate
  // fragment. Walking `childNodes` therefore skips template content, as
  // `querySelectorAll` and `document.title` do in Studio.
  const visit = (node: Node, rendered: boolean): void => {
    if (!("tagName" in node)) {
      if ("childNodes" in node) for (const child of node.childNodes) visit(child, rendered);
      return;
    }
    const isHtml = node.namespaceURI === htmlSpec.NS.HTML;
    // Studio reads every <link> and <style> before it removes elements, so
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
    if (stillRendered) readRenderedAttributes(node, result);
    for (const child of node.childNodes) visit(child, stillRendered);
  };
  visit(document, true);

  result.head.title = title ?? "";
  return result;
}

function readStylesheetLink(link: Element, links: ResourceReference[]): void {
  const href = attribute(link, "href");
  if (href === undefined || !isStylesheetLink({ rel: attribute(link, "rel"), href, disabled: hasAttribute(link, "disabled") })) return;
  links.push({ label: "<link href>", url: href, position: attributePosition(link, "href") });
}

/** Studio walks the attributes of every rendered element with the same shared rule. */
function readRenderedAttributes(element: Element, result: ScreenDocument): void {
  for (const attr of element.attrs) {
    // parse5 splits `xlink:href` into a prefix and a local name. The DOM reports the qualified name.
    const name = attr.prefix ? `${attr.prefix}:${attr.name}` : attr.name;
    const label = `<${element.tagName} ${name}>`;
    const position = attributePosition(element, name);
    if (name === screenLinkAttribute) result.screenLinks.push({ value: attr.value, position });
    switch (attributeAction(element.tagName, name, attr.value)) {
      case "load":
        result.references.push({ label, url: attr.value, position });
        break;
      case "srcset":
        for (const url of srcsetUrls(attr.value)) result.references.push({ label, url, position });
        break;
      case "style":
        result.embeddedCss.push({ kind: "style attribute", text: attr.value, position, element: element.tagName });
        break;
      case "remove":
      case "navigate":
      case "keep":
        break;
    }
  }
}

export function srcsetUrls(srcset: string): string[] {
  return srcsetReferences(srcset).map(({ url }) => url);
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
