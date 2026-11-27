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

/** The facts about one screen's HTML that validation checks. */
export interface ScreenDocument {
  /** Structurally a `ScreenHead`, with a position for each tag. */
  head: { title: string; meta: LocatedMetaTag[] };
}

/**
 * Parses a screen with a spec-compliant HTML parser, so validation reads the
 * same tree as the viewer's `DOMParser`. `DOMParser` documents have scripting
 * disabled, so `<noscript>` content is parsed as elements here too.
 */
export function readScreenDocument(source: string): ScreenDocument {
  const document = parse(source, { sourceCodeLocationInfo: true, scriptingEnabled: false });
  let title: string | undefined;
  const meta: LocatedMetaTag[] = [];

  // `childNodes` of a <template> are empty in parse5; its content is a separate
  // fragment. Walking `childNodes` therefore skips template content, as
  // `querySelectorAll` and `document.title` do.
  const visit = (node: Node): void => {
    if (!("tagName" in node)) {
      if ("childNodes" in node) node.childNodes.forEach(visit);
      return;
    }
    if (node.namespaceURI === htmlSpec.NS.HTML) {
      if (node.tagName === "title" && title === undefined) title = childText(node);
      const name = attribute(node, "name");
      if (node.tagName === "meta" && name !== undefined) {
        meta.push({ name, content: attribute(node, "content") ?? null, position: elementPosition(node) });
      }
    }
    node.childNodes.forEach(visit);
  };
  visit(document);

  return { head: { title: title ?? "", meta } };
}

function attribute(element: Element, name: string): string | undefined {
  return element.attrs.find((attr) => attr.name === name && attr.namespace === undefined)?.value;
}

function childText(element: Element): string {
  return element.childNodes.map((child) => ("value" in child && child.nodeName === "#text" ? child.value : "")).join("");
}

function elementPosition(element: Element): SourcePosition | undefined {
  const location = element.sourceCodeLocation;
  return location ? { line: location.startLine, column: location.startCol } : undefined;
}
