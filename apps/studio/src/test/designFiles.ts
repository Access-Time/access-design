import { vi } from "vitest";
import { designResourcePrefix, screenSourcePath } from "@access-design/shared/snapshot";
import type { ScreenSource } from "@access-design/shared/screenSource";

/** File text, or an HTTP status for a file that exists but cannot be read. */
export type DesignFile = string | { status: number };

/**
 * Serves design-folder files from memory through a `fetch` stub, at the URLs of
 * the local process. A screen source has empty metadata named after its file.
 * A path that is not in `files` gives 404. Restore with `vi.unstubAllGlobals()`.
 */
export function serveDesignFiles(files: Record<string, DesignFile>) {
  const fetcher = vi.fn(async (input: RequestInfo | URL): Promise<Response> => {
    const url = new URL(input instanceof Request ? input.url : input, window.location.href);
    if (url.pathname === screenSourcePath) {
      const path = url.searchParams.get("path") ?? "";
      const file = files[path];
      if (typeof file !== "string") return new Response(null, { status: file?.status ?? 404 });
      const source: ScreenSource = { source: file, metadata: { name: path, size: {}, diagnostics: [] } };
      return Response.json(source);
    }
    if (!url.pathname.startsWith(designResourcePrefix)) return new Response(null, { status: 404 });
    const file = files[decodeURIComponent(url.pathname.slice(designResourcePrefix.length))];
    if (typeof file === "string") return new Response(file);
    return new Response(null, { status: file?.status ?? 404 });
  });
  vi.stubGlobal("fetch", fetcher);
  return {
    /** Design paths and query strings of the design files that were fetched, in request order. */
    requested(): string[] {
      return fetcher.mock.calls.flatMap(([input]) => {
        const url = new URL(input instanceof Request ? input.url : input, window.location.href);
        return url.pathname.startsWith(designResourcePrefix) ? [url.pathname.slice(designResourcePrefix.length) + url.search] : [];
      });
    },
  };
}
