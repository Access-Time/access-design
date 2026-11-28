import { designResourcePrefix } from "@access-design/shared/snapshot";

export function designResourceUrl(path: string): URL {
  const encoded = path.split("/").map(encodeURIComponent).join("/");
  return new URL(designResourcePrefix + encoded, window.location.href);
}

export function designPathOf(url: URL): string | undefined {
  const base = new URL(designResourcePrefix, window.location.href);
  if (url.origin !== base.origin || !url.pathname.startsWith(base.pathname)) return undefined;
  try {
    return decodeURIComponent(url.pathname.slice(base.pathname.length));
  } catch {
    return undefined;
  }
}
