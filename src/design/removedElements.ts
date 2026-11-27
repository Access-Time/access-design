/**
 * Elements that the viewer removes, with their content, before it renders a
 * screen. They would load other documents, run code, or change how the viewer
 * resolves URLs. The viewer reads `<link>` and `<style>` before it removes them.
 * The validator skips the same elements, so both agree on what renders.
 */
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
