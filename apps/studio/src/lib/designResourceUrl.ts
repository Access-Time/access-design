import { designResourcePrefix } from "@access-design/shared/snapshot";
import { staticCanvasData } from "./staticCanvas";

/**
 * The URL of the design folder. The local process serves it below
 * `designResourcePrefix`. A static entry document lives in the design folder,
 * so there it is the folder of the page URL, at any hosting path.
 */
function designFolderUrl(): URL {
  return staticCanvasData() ? new URL(".", document.baseURI) : new URL(designResourcePrefix, window.location.href);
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
