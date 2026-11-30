import { expect, test, type Page } from "@playwright/test";
import { createDesignFolder, snapshotTree, type DesignFiles } from "./support/designFolder.js";
import { heightTag, screenElement, screenHtml, widthTag } from "./support/screenSources.js";
import { startStudio } from "./support/studioProcess.js";

/**
 * Document behaviour across several screens that share one Studio document:
 * style and ID isolation between screens, responsive image references, and
 * authored animations. Document-wide name collisions (`@keyframes`,
 * `@font-face`) are a known limit of the shared document, not tested here.
 */

test.use({ viewport: { width: 1600, height: 1200 } });

const size = [widthTag("400"), heightTag("300")];
const svg = (fill: string, width: number): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${width}"><rect width="100%" height="100%" fill="${fill}"/></svg>`;

async function openDesign(page: Page, files: DesignFiles): Promise<{ failed: string[]; done: () => Promise<void> }> {
  const folder = await createDesignFolder(files);
  const before = await snapshotTree(folder.designDir);
  const studio = await startStudio(folder.designDir);
  const failed: string[] = [];
  page.on("response", (response) => {
    if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`);
  });
  await page.goto(studio.url);
  return {
    failed,
    done: async () => {
      await studio.stop();
      expect(await snapshotTree(folder.designDir)).toEqual(before);
      await folder.dispose();
    },
  };
}

test("keeps each screen's rules and element IDs to that screen", async ({ page }) => {
  const design = await openDesign(page, {
    // Both pages sit under one parent page, so Studio shows both screens together.
    "screens/pages/a/first.html": screenHtml({
      title: "First",
      meta: size,
      css: "h1 { color: rgb(200, 0, 0); } #hero { background-color: rgb(0, 0, 200); } p { font-size: 30px; }",
      body: '<h1 id="hero">First</h1><p>First text</p>',
    }),
    "screens/pages/b/second.html": screenHtml({
      title: "Second",
      meta: size,
      css: "h1 { color: rgb(0, 150, 0); }",
      body: '<h1 id="hero">Second</h1><p>Second text</p>',
    }),
  });
  try {
    const style = (name: string, selector: string, property: "color" | "backgroundColor" | "fontSize") =>
      screenElement(page, name)
        .locator(selector)
        .evaluate((element, key) => getComputedStyle(element)[key], property);

    expect(await style("First", "h1", "color")).toBe("rgb(200, 0, 0)");
    expect(await style("First", "#hero", "backgroundColor")).toBe("rgb(0, 0, 200)");
    expect(await style("First", "p", "fontSize")).toBe("30px");

    expect(await style("Second", "h1", "color")).toBe("rgb(0, 150, 0)");
    expect(await style("Second", "#hero", "backgroundColor")).toBe("rgba(0, 0, 0, 0)");
    expect(await style("Second", "p", "fontSize")).toBe("16px");
  } finally {
    await design.done();
  }
});

test("loads responsive image references relative to each screen", async ({ page }) => {
  const design = await openDesign(page, {
    "shared/images/mark.svg": svg("rgb(10, 120, 80)", 40),
    "shared/images/mark@2x.svg": svg("rgb(10, 120, 80)", 80),
    "shared/images/wide.svg": svg("rgb(200, 100, 0)", 60),
    "screens/booking/mobile/srcset.html": screenHtml({
      title: "Srcset",
      meta: size,
      body: `
        <img class="density" src="../../../shared/images/mark.svg"
             srcset="../../../shared/images/mark.svg 1x, ../../../shared/images/mark@2x.svg 2x" width="40" height="40" alt="">
        <picture>
          <source srcset="../../../shared/images/wide.svg" media="(min-width: 1px)">
          <img class="picture" src="../../../shared/images/mark.svg" width="60" height="60" alt="">
        </picture>`,
    }),
  });
  try {
    const screen = screenElement(page, "Srcset");
    for (const [selector, file] of [
      ["img.density", "/design/shared/images/mark.svg"],
      ["img.picture", "/design/shared/images/wide.svg"],
    ] as const) {
      const image = screen.locator(selector);
      await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.complete && element.naturalWidth > 0)).toBe(true);
      const current = await image.evaluate((element: HTMLImageElement) => new URL(element.currentSrc).pathname);
      expect(current).toBe(file);
    }
    expect(design.failed).toEqual([]);
  } finally {
    await design.done();
  }
});

test("runs each screen's authored animations", async ({ page }) => {
  const design = await openDesign(page, {
    "screens/one.html": screenHtml({
      title: "Pulse",
      meta: size,
      css: "@keyframes pulse-one { from { opacity: 0.2; } to { opacity: 1; } } .mover { animation: pulse-one 2s infinite alternate; }",
      body: '<div class="mover">Pulse</div>',
    }),
    "screens/two.html": screenHtml({
      title: "Slide",
      meta: size,
      css: "@keyframes slide-two { from { translate: 0; } to { translate: 40px; } } .mover { animation: slide-two 2s infinite alternate; }",
      body: '<div class="mover">Slide</div>',
    }),
  });
  try {
    for (const [name, animation] of [
      ["Pulse", "pulse-one"],
      ["Slide", "slide-two"],
    ] as const) {
      const running = await screenElement(page, name)
        .locator(".mover")
        .evaluate((element) => element.getAnimations().map((item) => (item as CSSAnimation).animationName));
      expect(running).toEqual([animation]);
    }
  } finally {
    await design.done();
  }
});

test("preserves import media, supports, nested conditions, and layer precedence", async ({ page }) => {
  const design = await openDesign(page, {
    "screens/imports.html": screenHtml({ title: "Imports", meta: size,
      css: `@import "../styles/base.css" layer(base);
@import "../styles/override.css" layer(overrides);
@import "../styles/false-media.css" (max-width: 1px);
@import "../styles/false-supports.css" supports(display: impossible-value);
@import "../styles/nested.css" supports(display: grid) screen;`,
      body: '<p id="layered" class="layered">Layer</p><p class="media">Media</p><p class="supports">Supports</p><p class="nested">Nested</p>',
    }),
    "styles/base.css": "#layered.layered { color:rgb(100,0,0) }",
    "styles/override.css": ".layered { color:rgb(0,100,0) }",
    "styles/false-media.css": ".media { color:rgb(100,0,0) }",
    "styles/false-supports.css": ".supports { color:rgb(100,0,0) }",
    "styles/nested.css": '@import "inner.css" (min-width: 1px); @import "false-media.css" (max-width: 1px);',
    "styles/inner.css": ".nested { color:rgb(0,0,100) }",
  });
  try {
    const screen = screenElement(page, "Imports");
    await expect(screen.locator(".layered")).toHaveCSS("color", "rgb(0, 100, 0)");
    await expect(screen.locator(".nested")).toHaveCSS("color", "rgb(0, 0, 100)");
    for (const name of ["media", "supports"]) await expect(screen.locator(`.${name}`)).not.toHaveCSS("color", "rgb(100, 0, 0)");
    expect(design.failed).toEqual([]);
  } finally { await design.done(); }
});

test("renders a data URL srcset without requesting its payload as a local file", async ({ page }) => {
  const data = `data:image/svg+xml;base64,${Buffer.from(svg("red", 40)).toString("base64")}`;
  const design = await openDesign(page, {
    "screens/data.html": screenHtml({ title: "Data image", meta: size, body: `<img srcset="${data} 1x" alt="Inline">` }),
  });
  try {
    const image = screenElement(page, "Data image").getByRole("img", { name: "Inline" });
    await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(40);
    expect(await image.evaluate((element: HTMLImageElement) => element.currentSrc)).toBe(data);
    expect(design.failed).toEqual([]);
  } finally { await design.done(); }
});
