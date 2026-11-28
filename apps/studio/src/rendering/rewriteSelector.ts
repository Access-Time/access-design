/**
 * Rewrites a selector so document-level selectors target the stand-in elements
 * that replace `<html>` and `<body>` inside a rendered screen.
 *
 * - `html` and `body` type selectors become `ad-html` and `ad-body` (same specificity).
 * - `:root` and a top-level `:scope` become `[data-ad-root]` (same specificity).
 *
 * Strings, attribute selectors, escapes, and arguments of non-selector
 * pseudo-classes such as `:lang()` are copied unchanged.
 */
export function rewriteSelector(selector: string): string {
  let output = "";
  let index = 0;
  // For each open parenthesis: does it contain a selector list?
  const selectorContexts: boolean[] = [true];
  let pendingFunction = "";

  const inSelectorContext = (): boolean => selectorContexts[selectorContexts.length - 1] ?? true;

  while (index < selector.length) {
    const char = selector.charAt(index);

    if (char === '"' || char === "'") {
      const end = skipString(selector, index);
      output += selector.slice(index, end);
      index = end;
      continue;
    }
    if (char === "\\") {
      output += selector.slice(index, index + 2);
      index += 2;
      continue;
    }
    if (char === "[") {
      const end = skipAttribute(selector, index);
      output += selector.slice(index, end);
      index = end;
      continue;
    }
    if (char === "(") {
      selectorContexts.push(selectorFunctions.has(pendingFunction));
      pendingFunction = "";
      output += char;
      index += 1;
      continue;
    }
    if (char === ")") {
      if (selectorContexts.length > 1) selectorContexts.pop();
      output += char;
      index += 1;
      continue;
    }
    if (char === ":") {
      const colons = selector.charAt(index + 1) === ":" ? 2 : 1;
      const nameEnd = skipIdentifier(selector, index + colons);
      const name = selector.slice(index + colons, nameEnd).toLowerCase();
      const isFunction = selector.charAt(nameEnd) === "(";
      if (colons === 1 && !isFunction && (name === "root" || name === "scope") && inSelectorContext()) {
        output += "[data-ad-root]";
      } else {
        output += selector.slice(index, nameEnd);
      }
      pendingFunction = isFunction ? name : "";
      index = nameEnd;
      continue;
    }
    if (isIdentifierStart(char) && startsCompound(output) && inSelectorContext()) {
      const end = skipIdentifier(selector, index);
      const identifier = selector.slice(index, end);
      const replacement = documentElementNames[identifier.toLowerCase()];
      output += replacement ?? identifier;
      index = end;
      continue;
    }

    output += char;
    index += 1;
  }
  return output;
}

const documentElementNames: Record<string, string> = { html: "ad-html", body: "ad-body" };

/** Pseudo-classes whose arguments are selectors. `nth-child(An+B of S)` also takes one. */
const selectorFunctions = new Set([
  "is",
  "where",
  "not",
  "has",
  "matches",
  "-webkit-any",
  "-moz-any",
  "nth-child",
  "nth-last-child",
]);

/** A type selector can only start after a combinator, a list comma, an opening parenthesis, or the start. */
function startsCompound(output: string): boolean {
  const previous = output.charAt(output.length - 1);
  return previous === "" || /[\s>+~,(&]/.test(previous);
}

function isIdentifierStart(char: string): boolean {
  return /[A-Za-z_]/.test(char) || char.charCodeAt(0) > 0x7f;
}

function skipIdentifier(text: string, start: number): number {
  let index = start;
  while (index < text.length) {
    const char = text.charAt(index);
    if (char === "\\") index += 2;
    else if (/[A-Za-z0-9_-]/.test(char) || char.charCodeAt(0) > 0x7f) index += 1;
    else break;
  }
  return index;
}

function skipString(text: string, start: number): number {
  const quote = text.charAt(start);
  let index = start + 1;
  while (index < text.length) {
    const char = text.charAt(index);
    if (char === "\\") index += 2;
    else if (char === quote) return index + 1;
    else index += 1;
  }
  return index;
}

function skipAttribute(text: string, start: number): number {
  let index = start + 1;
  while (index < text.length) {
    const char = text.charAt(index);
    if (char === '"' || char === "'") index = skipString(text, index);
    else if (char === "\\") index += 2;
    else if (char === "]") return index + 1;
    else index += 1;
  }
  return index;
}
