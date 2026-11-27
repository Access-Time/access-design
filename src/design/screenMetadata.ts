/**
 * Screen name and dimension rules shared by the viewer and the CLI.
 *
 * This module has no DOM or Node.js dependencies. Each caller parses HTML with
 * its own parser and passes the relevant head facts in a `ScreenHead`.
 * Values are positive CSS pixel numbers without a unit. Each axis resolves
 * separately: metadata, then CSS on the root, then 1920 × 1080.
 */

import { readableName } from "./pages.js";

export type ScreenAxis = "width" | "height";

export const screenAxes: readonly ScreenAxis[] = ["width", "height"];

/** Proposed Full HD fallback from the spec. It is a fallback, not a maximum. */
export const fallbackScreenSize: Readonly<Record<ScreenAxis, number>> = { width: 1920, height: 1080 };

/** Metadata names for explicit screen dimensions, in lower case. */
export const dimensionMetadataNames: Readonly<Record<ScreenAxis, string>> = {
  width: "access-design-width",
  height: "access-design-height",
};

/** The facts about one HTML document that the metadata rules need. */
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

/** Explicit sizes in CSS pixels. An axis is absent when no usable value exists. */
export type PartialScreenSize = Partial<Record<ScreenAxis, number>>;

export interface ScreenMetadata {
  name: string;
  /** Valid explicit dimensions. An axis is absent when its tag is missing or has a diagnostic. */
  size: PartialScreenSize;
  diagnostics: ScreenMetadataDiagnostic[];
}

/**
 * - `invalid-dimension-metadata`: one tag for the axis, but its value is not a positive decimal number of CSS pixels.
 * - `duplicate-dimension-metadata`: more than one tag for the axis, even when the values agree.
 */
export type ScreenMetadataDiagnosticCode = "invalid-dimension-metadata" | "duplicate-dimension-metadata";

export interface ScreenMetadataDiagnostic {
  code: ScreenMetadataDiagnosticCode;
  axis: ScreenAxis;
  /** The metadata name, such as `access-design-width`. */
  metadataName: string;
  /** The `content` values of the offending tags, in document order. `null` means the attribute is missing. */
  values: (string | null)[];
  /** A complete sentence that says what is wrong and how to correct it. It does not include the file path. */
  message: string;
}

/** Reads the screen name, explicit dimensions, and dimension diagnostics. */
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

/** Where a resolved dimension came from. */
export type ScreenSizeSource = "metadata" | "css" | "fallback";

export interface ResolvedScreenSize {
  width: number;
  height: number;
  sources: Record<ScreenAxis, ScreenSizeSource>;
}

/**
 * Resolves each axis independently: valid explicit metadata, then the
 * authored CSS root size, then the Full HD fallback.
 */
export function resolveScreenSize(metadata: PartialScreenSize, css: PartialScreenSize): ResolvedScreenSize {
  const resolveAxis = (axis: ScreenAxis): [number, ScreenSizeSource] => {
    const fromMetadata = metadata[axis];
    if (fromMetadata !== undefined) return [fromMetadata, "metadata"];
    const fromCss = css[axis];
    if (fromCss !== undefined) return [fromCss, "css"];
    return [fallbackScreenSize[axis], "fallback"];
  };
  const [width, widthSource] = resolveAxis("width");
  const [height, heightSource] = resolveAxis("height");
  return { width, height, sources: { width: widthSource, height: heightSource } };
}

/**
 * Parses one dimension value: a positive, finite decimal number of CSS pixels
 * without units. Surrounding ASCII whitespace is ignored. Returns `undefined`
 * for any other value.
 */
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

/** Metadata names are ASCII case-insensitive. Surrounding whitespace is ignored. */
export function normalizeMetaName(name: string): string {
  return collapseWhitespace(name).replace(/[A-Z]/g, (letter) => letter.toLowerCase());
}

/** Strips and collapses ASCII whitespace, as `document.title` does. */
function collapseWhitespace(text: string): string {
  return text.replace(/[\t\n\f\r ]+/g, " ").trim();
}

/**
 * Turns a filename into a readable name, as the approved prototype does:
 * `choose-a_space.html` becomes `Choose a space`.
 */
function nameFromFileName(fileName: string): string {
  return readableName(fileName.replace(/\.html$/i, ""));
}
