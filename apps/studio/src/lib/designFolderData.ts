import type { DesignFolderData, LiveRevision } from "@access-design/shared/snapshot";
import { isScreenMetadata } from "./isScreenMetadata";

export function isDesignFolderData(value: unknown): value is DesignFolderData {
  if (typeof value !== "object" || value === null) return false;
  if (!("pages" in value) || !Array.isArray(value.pages) || !("screens" in value) || !Array.isArray(value.screens)) {
    return false;
  }
  const hasString = (record: unknown, key: string): boolean =>
    typeof record === "object" && record !== null && typeof Reflect.get(record, key) === "string";
  return (
    value.pages.every((page: unknown) => hasString(page, "path")) &&
    value.screens.every((screen: unknown) =>
      hasString(screen, "path") && hasString(screen, "page") && isScreenMetadata(Reflect.get(Object(screen), "metadata")))
  );
}

export function isLiveRevision(value: unknown): value is LiveRevision {
  return typeof value === "object" && value !== null &&
    "instanceId" in value && typeof value.instanceId === "string" &&
    "revision" in value && typeof value.revision === "number" &&
    (!("readError" in value) || typeof value.readError === "string");
}
