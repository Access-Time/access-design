import { designResourcePrefix } from "@access-design/shared/snapshot";
import { entryDocumentName } from "@access-design/shared/staticCanvas";
import { staticCanvasData } from "./staticCanvas";

/**
 * The URL of the design folder. The local process serves it below
 * `designResourcePrefix`. A static entry document lives in the design folder,
 * so there it is the folder of the page URL, at any hosting path.
 */
function designFolderUrl(): URL {
  return staticCanvasData() ? staticDesignFolderUrl() : new URL(designResourcePrefix, window.location.href);
}

/**
 * Some hosts serve the entry document at the folder URL without a trailing `/`
 * and do not redirect. That URL names the folder itself, not a file in its
 * parent. Only a URL that names the entry document file has the folder as its
 * parent. Resolving here keeps the address that people share unchanged.
 */
function staticDesignFolderUrl(): URL {
  const page = new URL(document.baseURI);
  page.search = "";
  page.hash = "";
  const segments = page.pathname.split("/");
  const last = segments[segments.length - 1];
  if (last !== "" && last !== entryDocumentName) page.pathname += "/";
  return new URL(".", page);
}

export function designResourceUrl(path: string): URL {
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  return new URL(encoded, designFolderUrl());
}

export function designPathOf(url: URL): string | undefined {
  const base = designFolderUrl();
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return undefined;
  try {
    return decodeURIComponent(url.pathname.slice(base.pathname.length));
  } catch {
    return undefined;
  }
}
