import type { Page } from "@playwright/test";

/**
 * The pan and zoom transform that Studio shows on the canvas world, as Studio
 * wrote it, for example `translate(10px, 20px) scale(0.5)`. Studio holds it in
 * a constructed stylesheet rule for the world's `data-ad-world` value, not in
 * the `style` attribute.
 */
export const canvasTransform = (page: Page): Promise<string> =>
  page.locator(".canvas-world").evaluate((world) => {
    const selector = `[data-ad-world="${world.getAttribute("data-ad-world")}"]`;
    const rule = document.adoptedStyleSheets
      .flatMap((sheet) => Array.from(sheet.cssRules))
      .find((candidate): candidate is CSSStyleRule => candidate instanceof CSSStyleRule && candidate.selectorText === selector);
    return rule?.style.getPropertyValue("transform") ?? "";
  });
