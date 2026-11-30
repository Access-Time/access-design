import { screenSourcePath } from "@access-design/shared/snapshot";
import type { ScreenSource } from "@access-design/shared/screenSource";
import type { ScreenMetadataDiagnostic } from "@access-design/shared/screenMetadata";
import { fetchWithRetry } from "./fetchWithRetry";

export async function loadScreenSource(path: string): Promise<ScreenSource> {
  const url = new URL(screenSourcePath, window.location.href);
  url.searchParams.set("path", path);
  const response = await fetchWithRetry(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`Could not load ${path}.`);
  const data: unknown = await response.json();
  if (!isScreenSource(data)) throw new Error("The local process sent an unexpected screen source.");
  if (data.source.trim() === "") throw new Error(`${path} is empty. It may still be being written.`);
  return data;
}

function isScreenSource(value: unknown): value is ScreenSource {
  if (typeof value !== "object" || value === null || !("source" in value) || typeof value.source !== "string") return false;
  if (!("metadata" in value) || typeof value.metadata !== "object" || value.metadata === null) return false;
  const metadata = value.metadata;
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
