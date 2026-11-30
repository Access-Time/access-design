import type { ScreenMetadata, ScreenMetadataDiagnostic } from "@access-design/shared/screenMetadata";

export function isScreenMetadata(metadata: unknown): metadata is ScreenMetadata {
  if (typeof metadata !== "object" || metadata === null) return false;
  if (!("name" in metadata) || typeof metadata.name !== "string") return false;
  if (!("size" in metadata) || typeof metadata.size !== "object" || metadata.size === null) return false;
  for (const axis of ["width", "height"]) {
    const size: unknown = Reflect.get(metadata.size, axis);
    if (size !== undefined && (typeof size !== "number" || !Number.isFinite(size) || size <= 0)) return false;
  }
  return "diagnostics" in metadata && Array.isArray(metadata.diagnostics) && metadata.diagnostics.every(isDiagnostic);
}

function isDiagnostic(value: unknown): value is ScreenMetadataDiagnostic {
  if (typeof value !== "object" || value === null) return false;
  if (!("code" in value) || (value.code !== "invalid-dimension-metadata" && value.code !== "duplicate-dimension-metadata")) return false;
  if (!("axis" in value) || (value.axis !== "width" && value.axis !== "height")) return false;
  if (!("metadataName" in value) || typeof value.metadataName !== "string") return false;
  if (!("message" in value) || typeof value.message !== "string") return false;
  return "values" in value && Array.isArray(value.values)
    && value.values.every((item: unknown) => item === null || typeof item === "string");
}
