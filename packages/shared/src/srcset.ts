export interface SrcsetReference {
  url: string;
  start: number;
  end: number;
}

// Commas can occur inside URLs; only separators outside descriptors end a candidate.
export function srcsetReferences(srcset: string): SrcsetReference[] {
  const references: SrcsetReference[] = [];
  let index = 0;
  while (index < srcset.length) {
    while (index < srcset.length && /[\t\n\f\r ,]/.test(srcset.charAt(index))) index++;
    if (index >= srcset.length) break;
    const start = index;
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
    if (url !== "") references.push({ url, start, end: start + url.length });
  }
  return references;
}
