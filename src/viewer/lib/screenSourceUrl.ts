import { designResourcePrefix } from "../../design/snapshot";

/** The URL at which the local process serves a design-folder file, such as a screen source. */
export function screenSourceUrl(path: string): URL {
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  return new URL(designResourcePrefix + encoded, window.location.href);
}

/**
 * The design-folder path of a URL that the local process serves, such as
 * `styles/theme.css`, or `undefined` for any other URL.
 */
export function designPathOf(url: URL): string | undefined {
  const base = new URL(designResourcePrefix, window.location.href);
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return undefined;
  try {
    return decodeURIComponent(url.pathname.slice(base.pathname.length));
  } catch {
    return undefined;
  }
}
