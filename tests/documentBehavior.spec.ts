import { expect, test, type Page } from "@playwright/test";
import { createDesignFolder, snapshotTree, type DesignFiles } from "./support/designFolder.js";
import { heightTag, screenElement, screenHtml, widthTag } from "./support/screenSources.js";
import { startViewer } from "./support/viewerProcess.js";

/**
 * Document behaviour across several screens that share one viewer document:
 * style and ID isolation between screens, responsive image references, and
 * authored animations. Document-wide name collisions (`@keyframes`,
 * `@font-face`) are a recorded limit in docs/rendering.md, not tested here.
 */

test.use({ viewport: { width: 1600, height: 1200 } });

const size = [widthTag("400"), heightTag("300")];
const svg = (fill: string, width: number): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${width}"><rect width="100%" height="100%" fill="${fill}"/></svg>`;

async function openDesign(page: Page, files: DesignFiles): Promise<{ failed: string[]; done: () => Promise<void> }> {
  const folder = await createDesignFolder(files);
  const before = await snapshotTree(folder.designDir);
  const viewer = await startViewer(folder.designDir);
  const failed: string[] = [];
  page.on("response", (response) => {
    if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`);
  });
  await page.goto(viewer.url);
  return {
    failed,
    done: async () => {
      await viewer.stop();
      expect(await snapshotTree(folder.designDir)).toEqual(before);
      await folder.dispose();
    },
  };
}

test("keeps each screen's rules and element IDs to that screen", async ({ page }) => {
  const design = await openDesign(page, {
    "screens/a/first.html": screenHtml({
      title: "First",
      meta: size,
      css: "h1 { color: rgb(200, 0, 0); } #hero { background-color: rgb(0, 0, 200); } p { font-size: 30px; }",
      body: '<h1 id="hero">First</h1><p>First text</p>',
    }),
    "screens/b/second.html": screenHtml({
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
