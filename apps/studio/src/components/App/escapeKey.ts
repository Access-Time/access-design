import { isTextEntry } from "../../lib/textEntry";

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
