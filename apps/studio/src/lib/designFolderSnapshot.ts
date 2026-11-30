import type { DesignFolderSnapshot } from "@access-design/shared/snapshot";

export function isDesignFolderSnapshot(value: unknown): value is DesignFolderSnapshot {
  if (typeof value !== "object" || value === null) return false;
  if (!("pages" in value) || !Array.isArray(value.pages) || !("screens" in value) || !Array.isArray(value.screens)) {
    return false;
  }
  const hasString = (record: unknown, key: string): boolean =>
    typeof record === "object" && record !== null && typeof Reflect.get(record, key) === "string";
  return (
    value.pages.every((page: unknown) => hasString(page, "path")) &&
    value.screens.every((screen: unknown) => hasString(screen, "path") && hasString(screen, "page"))
  );
}
