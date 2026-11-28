import { readableName } from "@access-design/shared/pages";
import {
  screenAxes,
  fallbackScreenSize,
  type ScreenAxis,
  type ScreenMetadata,
  type ScreenMetadataDiagnostic,
  type PartialScreenSize,
} from "@access-design/shared/screenMetadata";

export const dimensionMetadataNames: Readonly<Record<ScreenAxis, string>> = {
  width: "access-design-width",
  height: "access-design-height",
};

export interface ScreenHead {
  /** Text of the first `<title>` element, or an empty string when there is none. */
  title: string;
  /** Every `<meta>` element that has a `name` attribute, in document order. */
  meta: readonly MetaTag[];
}

export interface MetaTag {
  name: string;
  /** The `content` attribute, or `null` when the attribute is missing. */
  content: string | null;
}

export function readScreenMetadata(head: ScreenHead, fileName: string): ScreenMetadata {
  const size: PartialScreenSize = {};
  const diagnostics: ScreenMetadataDiagnostic[] = [];
  for (const axis of screenAxes) {
    const result = readDimension(head.meta, axis);
    if (typeof result === "number") size[axis] = result;
    else if (result) diagnostics.push(result);
  }
  return { name: collapseWhitespace(head.title) || nameFromFileName(fileName), size, diagnostics };
}

/** Accept only positive decimal CSS pixels. Units and exponent notation are invalid. */
export function parseDimensionValue(value: string | null): number | undefined {
  const trimmed = (value ?? "").replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, "");
  if (!/^(\d+(\.\d+)?|\.\d+)$/.test(trimmed)) return undefined;
  const pixels = Number(trimmed);
  return Number.isFinite(pixels) && pixels > 0 ? pixels : undefined;
}

function readDimension(meta: readonly MetaTag[], axis: ScreenAxis): number | ScreenMetadataDiagnostic | undefined {
  const metadataName = dimensionMetadataNames[axis];
  const values = meta.filter((tag) => normalizeMetaName(tag.name) === metadataName).map((tag) => tag.content);
  if (values.length === 0) return undefined;
  if (values.length > 1) {
    return {
      code: "duplicate-dimension-metadata",
      axis,
      metadataName,
      values,
      message: `${metadataName} is declared ${values.length} times. Keep exactly one ${metadataName} tag.`,
    };
  }
  const value = values[0] ?? null;
  const pixels = parseDimensionValue(value);
  if (pixels !== undefined) return pixels;
  const found = value === null ? "has no content attribute" : `has the value ${JSON.stringify(value)}`;
  return {
    code: "invalid-dimension-metadata",
    axis,
    metadataName,
    values,
    message: `${metadataName} ${found}. Use a positive number of CSS pixels without units, such as "${fallbackScreenSize[axis]}".`,
  };
}

export function normalizeMetaName(name: string): string {
  return collapseWhitespace(name).replace(/[A-Z]/g, (letter) => letter.toLowerCase());
}

/** Match document.title whitespace normalization. */
function collapseWhitespace(text: string): string {
  return text.replace(/[\t\n\f\r ]+/g, " ").trim();
}

function nameFromFileName(fileName: string): string {
  return readableName(fileName.replace(/\.html$/i, ""));
}
