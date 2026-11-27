import { parse, walk, type CssNode, type Selector } from "css-tree";
import type { SourcePosition } from "./screenDocument.js";

/** A URL that CSS loads, as written. */
export interface CssReference {
  label: "url()" | "image-set()" | "@import";
  url: string;
  position: SourcePosition | undefined;
}

/** A `width` or `height` declaration that applies to the screen root (`html`, `:root`, or `body`). */
export interface RootSizeDeclaration {
  property: "width" | "height";
  /** The value as written, without `!important`. */
  value: string;
  position: SourcePosition | undefined;
}

export interface CssFacts {
  /** `@import` rules that the browser applies, in order. */
  imports: CssReference[];
  /** `url()` values and `image-set()` strings in rules and declarations. */
  urls: CssReference[];
  rootSizes: RootSizeDeclaration[];
}

export interface CssSourceOptions {
  /** A full stylesheet, or the declarations of a `style` attribute. */
  context: "stylesheet" | "declarationList";
  /** Where the text starts in its file. */
  start?: SourcePosition | undefined;
  /** For a `style` attribute: whether it sits on `<html>` or `<body>`. */
  onRoot?: boolean;
}

const rootTypeSelectors = new Set(["html", "body"]);

/**
 * Reads the facts that validation checks from CSS text. css-tree recovers from
 * syntax errors as browsers do, so unparsable parts are skipped, not reported.
 */
export function readCssFacts(text: string, options: CssSourceOptions): CssFacts {
  const facts: CssFacts = { imports: [], urls: [], rootSizes: [] };
  const ast = parse(text, {
    context: options.context,
    positions: true,
    line: options.start?.line ?? 1,
    column: options.start?.column ?? 1,
    onParseError: () => undefined,
  });
  const position = (node: CssNode): SourcePosition | undefined =>
    node.loc ? { line: node.loc.start.line, column: node.loc.start.column } : undefined;

  // Browsers ignore an @import that follows any rule other than @charset, @layer statements, or another @import.
  let importsAllowed = options.context === "stylesheet";
  if (ast.type === "StyleSheet") {
    ast.children.forEach((rule) => {
      const isImport = rule.type === "Atrule" && rule.name.toLowerCase() === "import";
      if (isImport && importsAllowed) {
        const target = rule.prelude?.type === "AtrulePrelude" ? rule.prelude.children.first : null;
        if (target?.type === "Url" || target?.type === "String") {
          facts.imports.push({ label: "@import", url: target.value, position: position(target) });
        }
      }
      const keepsImports =
        isImport ||
        (rule.type === "Atrule" && (rule.name.toLowerCase() === "charset" || (rule.name.toLowerCase() === "layer" && !rule.block)));
      if (!keepsImports && rule.type !== "Raw") importsAllowed = false;
    });
  }

  walk(ast, function (node) {
    const atrule = this.atrule?.name.toLowerCase();
    if (node.type === "Url") {
      // @import targets are handled above. @namespace URLs name a namespace and load nothing.
      if (atrule === "import" || atrule === "namespace") return;
      facts.urls.push({ label: "url()", url: node.value, position: position(node) });
    } else if (node.type === "String" && this.function?.type === "Function" && /^(-webkit-)?image-set$/i.test(this.function.name)) {
      facts.urls.push({ label: "image-set()", url: node.value, position: position(node) });
    } else if (node.type === "Declaration") {
      const property = node.property.toLowerCase();
      if (property !== "width" && property !== "height") return;
      const targetsRoot = options.context === "declarationList" ? options.onRoot === true : ruleTargetsRoot(this.rule);
      if (!targetsRoot) return;
      const value = node.value.loc ? text.slice(node.value.loc.start.offset, node.value.loc.end.offset) : "";
      facts.rootSizes.push({ property, value: value.trim(), position: position(node) });
    }
  });
  return facts;
}

/** A rule targets the screen root when the subject of one of its selectors is `html`, `:root`, or `body`. */
function ruleTargetsRoot(rule: CssNode | null): boolean {
  if (rule?.type !== "Rule" || rule.prelude.type !== "SelectorList") return false;
  let targets = false;
  rule.prelude.children.forEach((selector) => {
    if (selector.type === "Selector" && subjectIsRoot(selector)) targets = true;
  });
  return targets;
}

function subjectIsRoot(selector: Selector): boolean {
  const parts = selector.children.toArray();
  let lastCombinator = -1;
  parts.forEach((part, index) => {
    if (part.type === "Combinator") lastCombinator = index;
  });
  return parts
    .slice(lastCombinator + 1)
    .some(
      (part) =>
        (part.type === "TypeSelector" && rootTypeSelectors.has(part.name.replace(/^.*\|/, "").toLowerCase())) ||
        (part.type === "PseudoClassSelector" && part.name.toLowerCase() === "root"),
    );
}
