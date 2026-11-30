import { staticCanvasDataId, type StaticCanvasData } from "@access-design/shared/staticCanvas";
import { isDesignFolderSnapshot } from "./designFolderSnapshot";
import { isScreenMetadata } from "./isScreenMetadata";

let cached: { document: Document; data: StaticCanvasData | undefined } | undefined;

/**
 * The data that `access-design build` wrote into a static entry document, or
 * `undefined` in the live Studio page. Throws when the data is not valid.
 */
export function staticCanvasData(): StaticCanvasData | undefined {
  const page: Document | undefined = globalThis.document;
  if (!page) return undefined;
  if (cached?.document !== page) cached = { document: page, data: readStaticCanvasData(page) };
  return cached.data;
}

function readStaticCanvasData(page: Document): StaticCanvasData | undefined {
  const element = page.getElementById(staticCanvasDataId);
  if (!element) return undefined;
  let data: unknown;
  try {
    data = JSON.parse(element.textContent ?? "");
  } catch {
    data = undefined;
  }
  if (!isStaticCanvasData(data)) {
    throw new Error("This canvas has unexpected data. Run access-design build again to write a new index.html.");
  }
  return data;
}

function isStaticCanvasData(value: unknown): value is StaticCanvasData {
  return isDesignFolderSnapshot(value) && value.screens.every((screen) => "metadata" in screen && isScreenMetadata(screen.metadata));
}
