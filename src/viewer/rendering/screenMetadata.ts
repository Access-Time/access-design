/** Proposed Full HD fallback from the spec, used when a dimension is not declared. */
export const fallbackScreenSize = { width: 1920, height: 1080 } as const;

export interface ScreenMetadata {
  name: string;
  width: number;
  height: number;
}

/**
 * Reads the screen name and explicit dimensions from an HTML document.
 * Missing or unusable metadata falls back to the default size. CSS-based sizing
 * and metadata diagnostics belong to the metadata-and-sizes slice.
 */
export function readScreenMetadata(source: Document, fileName: string): ScreenMetadata {
  return {
    name: source.title.trim() || fileName,
    width: readDimension(source, "access-design-width") ?? fallbackScreenSize.width,
    height: readDimension(source, "access-design-height") ?? fallbackScreenSize.height,
  };
}

function readDimension(source: Document, metadataName: string): number | undefined {
  const tags = Array.from(source.querySelectorAll("meta[name]")).filter(
    (meta) => meta.getAttribute("name")?.trim().toLowerCase() === metadataName,
  );
  // Duplicate tags are an error even when they agree, so none of them is used.
  if (tags.length !== 1) return undefined;
  const value = tags[0]?.getAttribute("content")?.trim() ?? "";
  if (!/^(\d+(\.\d+)?|\.\d+)$/.test(value)) return undefined;
  const pixels = Number(value);
  return Number.isFinite(pixels) && pixels > 0 ? pixels : undefined;
}
