/** Studio reads styles before removing these elements. Validation must ignore the same active content. */
export const removedElementNames: readonly string[] = [
  "script",
  "noscript",
  "iframe",
  "frame",
  "frameset",
  "object",
  "embed",
  "portal",
  "base",
  "meta",
  "link",
  "style",
];
