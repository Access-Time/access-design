import { designResourcePrefix } from "../../design/snapshot";

/** The URL at which the local process serves a design-folder file, such as a screen source. */
export function screenSourceUrl(path: string): URL {
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  return new URL(designResourcePrefix + encoded, window.location.href);
}
