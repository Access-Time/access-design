import { decodeDesignPath } from "@access-design/shared/designPaths";
import { entryDocumentName } from "@access-design/shared/entryDocument";

// A base for resolving portable files even when the page URL is about:srcdoc.
export const embeddedDesignUrl = new URL("https://access-design.invalid/design/");

/**
 * The URL of the design folder: the folder of the entry document, at any
 * hosting path. Some hosts serve the entry document at the folder URL without
 * a trailing `/` and do not redirect. That URL names the folder itself, not a
 * file in its parent. Only a URL that names the entry document file has the
 * folder as its parent. Resolving here keeps the address that people share unchanged.
 */
function designFolderUrl(): URL {
  const page = new URL(document.baseURI);
  page.search = "";
  page.hash = "";
  const segments = page.pathname.split("/");
  const last = segments[segments.length - 1];
  if (last !== "" && last !== entryDocumentName) page.pathname += "/";
  return new URL(".", page);
}

export function designResourceUrl(path: string, base = designFolderUrl()): URL {
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  return new URL(encoded, base);
}

/**
 * The design-folder path that a URL names, or `undefined` for a URL outside
 * the design folder or one that names no design file. An encoded separator
 * such as `%2F` names no design file, as the local server answers 404 for it,
 * so a screen does not track it as a dependency.
 */
export function designPathOf(url: URL, base = designFolderUrl()): string | undefined {
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return undefined;
  const decoded = decodeDesignPath(url.pathname.slice(base.pathname.length));
  return decoded.kind === "path" ? decoded.path : undefined;
}
