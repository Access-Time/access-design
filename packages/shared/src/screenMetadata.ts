import { readableName } from "./pages.js";

export type ScreenAxis = "width" | "height";

export const screenAxes: readonly ScreenAxis[] = ["width", "height"];

export const fallbackScreenSize: Readonly<Record<ScreenAxis, number>> = { width: 1920, height: 1080 };

/** Dimensions use CSS pixels; an absent axis has no usable explicit value. */
export type PartialScreenSize = Partial<Record<ScreenAxis, number>>;

export interface ScreenMetadata {
  name: string;
  size: PartialScreenSize;
  /** Dimension diagnostics only. Arrangement diagnostics are kept in `arrangementMetadata`. */
  diagnostics: ScreenMetadataDiagnostic[];
  arrangementMetadata: ArrangementMetadata;
}

export type ScreenMetadataDiagnosticCode = "invalid-dimension-metadata" | "duplicate-dimension-metadata";

export interface ScreenMetadataDiagnostic {
  code: ScreenMetadataDiagnosticCode;
  axis: ScreenAxis;
  metadataName: string;
  /** Values keep tag order; null means a missing content attribute. */
  values: (string | null)[];
  /** Messages omit the file path; callers supply it. */
  message: string;
}

export const dimensionMetadataNames: Readonly<Record<ScreenAxis, string>> = {
  width: "access-design-width",
  height: "access-design-height",
};

export type ArrangementAxis = "row" | "column";

export const arrangementAxes: readonly ArrangementAxis[] = ["row", "column"];

export const arrangementMetadataNames: Readonly<Record<ArrangementAxis, string>> = {
  row: "access-design-row",
  column: "access-design-column",
};

/** Grid indices of a screen in its page. An omitted axis has no tag or an invalid tag. */
export interface ArrangementMetadata extends Partial<Record<ArrangementAxis, number>> {
  diagnostics: ArrangementMetadataDiagnostic[];
}

export type ArrangementMetadataDiagnosticCode = "invalid-arrangement-metadata" | "duplicate-arrangement-metadata";

export interface ArrangementMetadataDiagnostic {
  code: ArrangementMetadataDiagnosticCode;
  axis: ArrangementAxis;
  metadataName: string;
  /** Values keep tag order; null means a missing content attribute. */
  values: (string | null)[];
  /** Messages omit the file path; callers supply it. */
  message: string;
}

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
  return {
    name: collapseWhitespace(head.title) || nameFromFileName(fileName),
    size,
    diagnostics,
    arrangementMetadata: readArrangementMetadata(head.meta),
  };
}

/** Accept only positive decimal CSS pixels. Units and exponent notation are invalid. */
export function parseDimensionValue(value: string | null): number | undefined {
  const trimmed = trimHtmlWhitespace(value ?? "");
  if (!/^(\d+(\.\d+)?|\.\d+)$/.test(trimmed)) return undefined;
  const pixels = Number(trimmed);
  return Number.isFinite(pixels) && pixels > 0 ? pixels : undefined;
}

/** Accept only exactly representable signed whole numbers. A plus sign, fractions, units, and exponents are invalid. */
export function parseArrangementValue(value: string | null): number | undefined {
  const trimmed = trimHtmlWhitespace(value ?? "");
  if (!/^-?\d+$/.test(trimmed)) return undefined;
  const index = Number(trimmed);
  // `+ 0` turns -0 into 0, so "-0" and "0" name the same grid index.
  return Number.isSafeInteger(index) ? index + 0 : undefined;
}

function readDimension(meta: readonly MetaTag[], axis: ScreenAxis): number | ScreenMetadataDiagnostic | undefined {
  const metadataName = dimensionMetadataNames[axis];
  const result = readMetadataValue(meta, metadataName, parseDimensionValue);
  if (result === undefined || typeof result === "number") return result;
  const values = result.values;
  if (result.problem === "duplicate") {
    return { code: "duplicate-dimension-metadata", axis, metadataName, values, message: duplicateMessage(metadataName, values) };
  }
  return {
    code: "invalid-dimension-metadata",
    axis,
    metadataName,
    values,
    message: `${invalidFinding(metadataName, values)}. Use a positive number of CSS pixels without units, such as "${fallbackScreenSize[axis]}".`,
  };
}

function readArrangementMetadata(meta: readonly MetaTag[]): ArrangementMetadata {
  const metadata: ArrangementMetadata = { diagnostics: [] };
  for (const axis of arrangementAxes) {
    const metadataName = arrangementMetadataNames[axis];
    const result = readMetadataValue(meta, metadataName, parseArrangementValue);
    if (result === undefined) continue;
    if (typeof result === "number") {
      metadata[axis] = result;
      continue;
    }
    const values = result.values;
    metadata.diagnostics.push(result.problem === "duplicate"
      ? { code: "duplicate-arrangement-metadata", axis, metadataName, values, message: duplicateMessage(metadataName, values) }
      : {
          code: "invalid-arrangement-metadata",
          axis,
          metadataName,
          values,
          message: `${invalidFinding(metadataName, values)}. Use a whole number without units, such as "0" or "-1".`,
        });
  }
  return metadata;
}

type MetadataValueResult = number | { problem: "duplicate" | "invalid"; values: (string | null)[] } | undefined;

function readMetadataValue(meta: readonly MetaTag[], metadataName: string, parse: (value: string | null) => number | undefined): MetadataValueResult {
  const values = meta.filter((tag) => normalizeMetaName(tag.name) === metadataName).map((tag) => tag.content);
  if (values.length === 0) return undefined;
  if (values.length > 1) return { problem: "duplicate", values };
  return parse(values[0] ?? null) ?? { problem: "invalid", values };
}

function duplicateMessage(metadataName: string, values: readonly (string | null)[]): string {
  return `${metadataName} is declared ${values.length} times. Keep exactly one ${metadataName} tag.`;
}

function invalidFinding(metadataName: string, values: readonly (string | null)[]): string {
  const value = values[0] ?? null;
  return `${metadataName} ${value === null ? "has no content attribute" : `has the value ${JSON.stringify(value)}`}`;
}

export function normalizeMetaName(name: string): string {
  return collapseWhitespace(name).replace(/[A-Z]/g, (letter) => letter.toLowerCase());
}

function trimHtmlWhitespace(text: string): string {
  return text.replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, "");
}

/** Match document.title whitespace normalization. */
function collapseWhitespace(text: string): string {
  return text.replace(/[\t\n\f\r ]+/g, " ").trim();
}

function nameFromFileName(fileName: string): string {
  return readableName(fileName.replace(/\.html$/i, ""));
}
