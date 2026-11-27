import type { Locator, Page } from "@playwright/test";

export interface ScreenSourceOptions {
  title?: string;
  /** Raw `<meta>` tags placed in the head, for example `<meta name="access-design-width" content="390">`. */
  meta?: string[];
  css?: string;
  /** Attributes on the `<html>` element. */
  htmlAttributes?: string;
  body?: string;
}

/** Builds a small standards-mode HTML screen. */
export function screenHtml(options: ScreenSourceOptions = {}): string {
  const title = options.title === undefined ? "" : `  <title>${options.title}</title>\n`;
  const meta = (options.meta ?? []).map((tag) => `  ${tag}\n`).join("");
  const css = options.css === undefined ? "" : `  <style>${options.css}</style>\n`;
  return `<!doctype html>
<html${options.htmlAttributes ? ` ${options.htmlAttributes}` : ""}>
<head>
  <meta charset="utf-8">
${title}${meta}${css}</head>
<body>${options.body ?? "<p>Screen content</p>"}</body>
</html>
`;
}

export function widthTag(content: string): string {
  return `<meta name="access-design-width" content="${content}">`;
}

export function heightTag(content: string): string {
  return `<meta name="access-design-height" content="${content}">`;
}

/** The figure that shows one screen, found by its visible name. */
export function screenFigure(page: Page, name: string): Locator {
  return page.getByRole("figure", { name, exact: true });
}

/** The rendered screen element inside a figure. Its box is the screen frame. */
export function screenElement(page: Page, name: string): Locator {
  return screenFigure(page, name).locator("[data-ad-screen]");
}

/** The diagnostic messages that the viewer shows for one screen. */
export function screenDiagnostics(page: Page, name: string): Locator {
  return screenFigure(page, name).getByRole("list", { name: "Screen diagnostics" }).getByRole("listitem");
}

/**
 * Reads the frame size in CSS pixels from layout, not from transformed client
 * rectangles, so canvas transforms and device pixel ratio do not change it.
 */
export async function frameSize(page: Page, name: string): Promise<{ width: number; height: number }> {
  const screen = screenElement(page, name);
  await screen.waitFor();
  return screen.evaluate((element) => {
    const style = getComputedStyle(element);
    return { width: parseFloat(style.width), height: parseFloat(style.height) };
  });
}
