const textEntryTags = new Set(["INPUT", "TEXTAREA", "SELECT"]);

/** Whether a key event target is a text control or editable content, which keeps its keys for typing. */
export function isTextEntry(target: unknown): boolean {
  if (typeof target !== "object" || target === null) return false;
  if ("isContentEditable" in target && target.isContentEditable === true) return true;
  return "tagName" in target && typeof target.tagName === "string" && textEntryTags.has(target.tagName.toUpperCase());
}
