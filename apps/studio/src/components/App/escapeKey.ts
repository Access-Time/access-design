const textEntryTags = new Set(["INPUT", "TEXTAREA", "SELECT"]);

export interface EscapeKeyEvent {
  key: string;
  defaultPrevented: boolean;
  target: unknown;
}

/**
 * Escape clears the focused screen wherever keyboard focus is in Studio.
 * A text control keeps Escape for itself, and a key that an earlier handler
 * already used is left alone.
 */
export function escapeClearsFocus(event: EscapeKeyEvent): boolean {
  return event.key === "Escape" && !event.defaultPrevented && !isTextEntry(event.target);
}

function isTextEntry(target: unknown): boolean {
  if (typeof target !== "object" || target === null) return false;
  if ("isContentEditable" in target && target.isContentEditable === true) return true;
  return "tagName" in target && typeof target.tagName === "string" && textEntryTags.has(target.tagName.toUpperCase());
}
