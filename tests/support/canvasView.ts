import type { Page } from "@playwright/test";

/**
 * The pan and zoom transform that Studio shows on the canvas world, as Studio
 * wrote it, for example `translate(10px, 20px) scale(0.5)`. Studio holds it in
 * a Web Animations effect, not in the `style` attribute.
 */
export const canvasTransform = (page: Page): Promise<string> =>
  page.locator(".canvas-world").evaluate((world) => {
    const effect = world.getAnimations()[0]?.effect;
    const transform = effect instanceof KeyframeEffect ? effect.getKeyframes()[0]?.transform : undefined;
    return typeof transform === "string" ? transform : "";
  });
