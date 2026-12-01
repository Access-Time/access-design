import type { StudioLocation, StudioState } from "./studioState";

// Studio keeps its location in the URL hash, which works on any static host, from any sub-path.

type ShownLocation = Pick<StudioState, "data" | "selectedPage" | "focusedScreen" | "historyEntry">;
type BrowserLocation = Pick<Location, "pathname" | "search" | "hash">;

interface LocationUpdate {
  method: "push" | "replace";
  url: string;
}

export function readStudioLocation(hash: string): StudioLocation {
  const values = new Map<string, string>();
  for (const part of hash.replace(/^#/, "").split("&")) {
    const separator = part.indexOf("=");
    if (separator < 0) continue;
    const key = part.slice(0, separator);
    const value = decodeValue(part.slice(separator + 1));
    if (value !== undefined && !values.has(key)) values.set(key, value);
  }
  return { page: values.get("page") ?? null, screen: values.get("screen") ?? null };
}

/** An empty hash while no page is shown. */
export function studioLocationHash({ selectedPage, focusedScreen }: Pick<StudioState, "selectedPage" | "focusedScreen">): string {
  if (selectedPage === null) return "";
  const screen = focusedScreen === null ? "" : `&screen=${encodeValue(focusedScreen)}`;
  return `#page=${encodeValue(selectedPage)}${screen}`;
}

/** How to make the URL name what Studio shows. While there is no data, the URL keeps what it names. */
export function locationUpdate(current: BrowserLocation, shown: ShownLocation): LocationUpdate | undefined {
  if (!shown.data) return undefined;
  const hash = studioLocationHash(shown);
  if (hash === current.hash) return undefined;
  return { method: shown.historyEntry, url: `${current.pathname}${current.search}${hash}` };
}

/** Slashes stay readable, and `&` and `=` stay out of the way of the keys. */
function encodeValue(value: string): string {
  return encodeURIComponent(value).replaceAll("%2F", "/");
}

function decodeValue(value: string): string | undefined {
  try {
    return decodeURIComponent(value);
  } catch {
    return undefined;
  }
}
