import { vi } from "vitest";
import { designPathOf } from "../lib/designResourceUrl";

/** File text, or an HTTP status for a file that exists but cannot be read. */
export type DesignFile = string | { status: number };

/**
 * Serves design-folder files from memory through a `fetch` stub, at their URLs
 * in the folder of the page. A path that is not in `files` gives 404. Restore
 * with `vi.unstubAllGlobals()`.
 */
export function serveDesignFiles(files: Record<string, DesignFile>) {
  const urlOf = (input: RequestInfo | URL): URL => new URL(input instanceof Request ? input.url : input, document.baseURI);
  const fetcher = vi.fn(async (input: RequestInfo | URL): Promise<Response> => {
    const path = designPathOf(urlOf(input));
    const file = path === undefined ? undefined : files[path];
    if (typeof file === "string") return new Response(file);
    return new Response(null, { status: file?.status ?? 404 });
  });
  vi.stubGlobal("fetch", fetcher);
  return {
    /** Design paths and query strings of the design files that were fetched, in request order. */
    requested(): string[] {
      return fetcher.mock.calls.flatMap(([input]) => {
        const url = urlOf(input);
        const path = designPathOf(url);
        return path === undefined ? [] : [path + url.search];
      });
    },
  };
}
