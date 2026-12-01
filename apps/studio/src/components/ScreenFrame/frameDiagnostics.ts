export interface FrameDiagnostics {
  messages: readonly string[];
  /**
   * Every message, one per line. The list can show only part of a long text,
   * so the frame also gives the full text as a tooltip.
   */
  fullText: string;
}

/**
 * The diagnostics a screen frame shows: the problems of the screen itself,
 * then the problems with its place in its page's screen arrangement.
 * `undefined` when there are none.
 */
export function frameDiagnostics(
  frameMessages: readonly string[],
  arrangementMessages: readonly string[] = [],
): FrameDiagnostics | undefined {
  const messages = [...frameMessages, ...arrangementMessages];
  return messages.length > 0 ? { messages, fullText: messages.join("\n") } : undefined;
}
