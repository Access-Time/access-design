export type ScreenAxis = "width" | "height";

export const screenAxes: readonly ScreenAxis[] = ["width", "height"];

export const fallbackScreenSize: Readonly<Record<ScreenAxis, number>> = { width: 1920, height: 1080 };

/** Dimensions use CSS pixels; an absent axis has no usable explicit value. */
export type PartialScreenSize = Partial<Record<ScreenAxis, number>>;

export interface ScreenMetadata {
  name: string;
  size: PartialScreenSize;
  diagnostics: ScreenMetadataDiagnostic[];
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

