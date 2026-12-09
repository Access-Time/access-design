import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test as base, type Locator, type Page } from "@playwright/test";
import { createDesignFolder, type DesignFiles } from "./support/designFolder.js";
import { heightTag, screenElement, screenHtml, widthTag } from "./support/screenSources.js";
import { canvasTransform } from "./support/canvasView.js";
import { startStudio } from "./support/studioProcess.js";

/**
 * Studio pauses screen animations below 25% zoom and skips the rendering of
 * screens outside the canvas viewport. The screens animate `width`, which
 * needs a layout on every frame. The default viewport is 1280 × 720.
 */
interface OpenDesign {
  write(relativePath: string, contents: string): Promise<void>;
}

const test = base.extend<{ openDesign: (files: DesignFiles) => Promise<OpenDesign> }>({
  openDesign: async ({ page }, use) => {
    const cleanups: (() => Promise<unknown>)[] = [];
    try {
      await use(async (files) => {
        const folder = await createDesignFolder(files);
        cleanups.push(() => folder.dispose());
        const studio = await startStudio(folder.designDir);
        cleanups.push(() => studio.stop());
        await page.goto(studio.url);
        return {
          write: async (relativePath, contents) => {
            const file = path.join(folder.designDir, relativePath);
            await mkdir(path.dirname(file), { recursive: true });
            await writeFile(file, contents);
          },
        };
      });
    } finally {
      for (const cleanup of cleanups.reverse()) await cleanup();
    }
  },
});

const animationCss = "@keyframes grow { from { width: 10px } to { width: 300px } } .bar { height: 20px; background: teal; animation: grow 2s linear infinite; }";

const animatedScreen = (title: string, width = 360, extraBody = ""): string =>
  screenHtml({
    title,
    meta: [widthTag(String(width)), heightTag("700")],
    css: animationCss,
    body: `<div class="bar"></div>${extraBody}`,
  });

const zoomLabel = (page: Page): Locator => page.getByRole("toolbar", { name: "Canvas zoom controls" }).locator(".zoom-label");
const toolbarButton = (page: Page, name: string): Locator =>
  page.getByRole("toolbar", { name: "Canvas zoom controls" }).getByRole("button", { name, exact: true });

/** The exact zoom as a percentage. The zoom label rounds it, so 24.6% shows as 25%. */
async function zoomPercent(page: Page): Promise<number> {
  const scale = /scale\(([\d.e-]+)\)/.exec(await canvasTransform(page))?.[1];
  if (scale === undefined) throw new Error("The canvas transform has no scale.");
  return Number(scale) * 100;
}

/** The play state of every animation in the named screen. */
const playStates = (page: Page, name: string): Promise<string[]> =>
  screenElement(page, name).evaluate((screen) => screen.getAnimations({ subtree: true }).map((animation) => animation.playState));

/** True when the browser renders the screen; false when `content-visibility: auto` skips it. */
const isRendered = (page: Page, name: string): Promise<boolean> =>
  screenElement(page, name).evaluate((screen) => screen.checkVisibility({ contentVisibilityAuto: true }));

async function zoomWithToolbar(page: Page, name: "Zoom in" | "Zoom out", until: (percent: number) => boolean): Promise<void> {
  while (!until(await zoomPercent(page))) {
    const before = await zoomLabel(page).textContent();
    await toolbarButton(page, name).click();
    await expect(zoomLabel(page)).not.toHaveText(before ?? "");
  }
}

async function zoomWithWheel(page: Page, deltaY: number, until: (percent: number) => boolean): Promise<void> {
  await page.mouse.move(640, 400);
  while (!until(await zoomPercent(page))) {
    const before = await zoomLabel(page).textContent();
    await page.keyboard.down("Control");
    await page.mouse.wheel(0, deltaY);
    await page.keyboard.up("Control");
    await expect(zoomLabel(page)).not.toHaveText(before ?? "");
  }
}

const below = (percent: number): boolean => percent < 25;
const atLeast = (percent: number): boolean => percent >= 25;

test("pauses animations below 25% zoom and runs them again at 25% or more, with the toolbar and the wheel", async ({ page, openDesign }) => {
  await openDesign({ "screens/home.html": animatedScreen("Home"), "screens/menu.html": animatedScreen("Menu") });
  await expect(screenElement(page, "Menu")).toBeVisible();
  expect(await zoomPercent(page)).toBeGreaterThanOrEqual(25);
  await expect.poll(() => playStates(page, "Home")).toEqual(["running"]);

  await zoomWithToolbar(page, "Zoom out", below);
  await expect.poll(() => playStates(page, "Home")).toEqual(["paused"]);
  await expect.poll(() => playStates(page, "Menu")).toEqual(["paused"]);

  await zoomWithWheel(page, -10, atLeast);
  await expect.poll(() => playStates(page, "Home")).toEqual(["running"]);
  await expect.poll(() => playStates(page, "Menu")).toEqual(["running"]);

  await zoomWithWheel(page, 10, below);
  await expect.poll(() => playStates(page, "Home")).toEqual(["paused"]);

  await zoomWithToolbar(page, "Zoom in", atLeast);
  await expect.poll(() => playStates(page, "Home")).toEqual(["running"]);
});

test("a paused animation keeps its frame until the zoom returns to 25%", async ({ page, openDesign }) => {
  await openDesign({ "screens/home.html": animatedScreen("Home") });
  await expect(screenElement(page, "Home")).toBeVisible();
  await zoomWithToolbar(page, "Zoom out", below);
  await expect.poll(() => playStates(page, "Home")).toEqual(["paused"]);
  const bar = screenElement(page, "Home").locator(".bar");
  // A pause takes effect at the next frame; `ready` resolves then.
  const width = await bar.evaluate(async (element) => {
    await Promise.all(element.getAnimations().map((animation) => animation.ready));
    return getComputedStyle(element).width;
  });
  await page.waitForTimeout(300);
  expect(await bar.evaluate((element) => getComputedStyle(element).width)).toBe(width);
});

test("a page that Fit opens below 25% starts with paused animations", async ({ page, openDesign }) => {
  await openDesign({ "screens/wide.html": animatedScreen("Wide", 6000) });
  await expect(screenElement(page, "Wide")).toBeVisible();
  await expect.poll(() => zoomPercent(page)).toBeLessThan(25);
  await expect.poll(() => playStates(page, "Wide")).toEqual(["paused"]);
});

test("an animation that a live update adds while zoomed out stays paused", async ({ page, openDesign }) => {
  const design = await openDesign({ "screens/home.html": animatedScreen("Home") });
  await expect(screenElement(page, "Home")).toBeVisible();
  await zoomWithToolbar(page, "Zoom out", below);
  await expect.poll(() => playStates(page, "Home")).toEqual(["paused"]);

  await design.write("screens/home.html", animatedScreen("Home", 360, '<div class="bar added"></div>'));
  await expect(screenElement(page, "Home").locator(".added")).toHaveCount(1);
  await expect.poll(() => playStates(page, "Home")).toEqual(["paused", "paused"]);

  await zoomWithToolbar(page, "Zoom in", atLeast);
  await expect.poll(() => playStates(page, "Home")).toEqual(["running", "running"]);
});

test("skips screens outside the viewport and renders them when they are panned into view", async ({ page, openDesign }) => {
  await openDesign({ "screens/home.html": animatedScreen("Home"), "screens/menu.html": animatedScreen("Menu") });
  await expect(screenElement(page, "Menu")).toBeVisible();
  await expect.poll(() => isRendered(page, "Home")).toBe(true);
  await expect.poll(() => isRendered(page, "Menu")).toBe(true);

  // The wheel pans. Move both screens far to the left, out of the viewport.
  await page.mouse.move(640, 400);
  for (let step = 0; step < 6; step++) await page.mouse.wheel(1000, 0);
  await expect.poll(() => isRendered(page, "Home")).toBe(false);
  await expect.poll(() => isRendered(page, "Menu")).toBe(false);
  // The DOM of a skipped screen stays in place for agents and feedback tools.
  await expect(screenElement(page, "Home").locator(".bar")).toHaveCount(1);

  for (let step = 0; step < 6; step++) await page.mouse.wheel(-1000, 0);
  await expect.poll(() => isRendered(page, "Home")).toBe(true);
  await expect.poll(() => playStates(page, "Home")).toEqual(["running"]);
});

test("crossing 25% zoom changes no attribute that design selectors can match", async ({ page, openDesign }) => {
  await openDesign({ "screens/home.html": animatedScreen("Home"), "screens/menu.html": animatedScreen("Menu") });
  await expect(screenElement(page, "Menu")).toBeVisible();
  await page.evaluate(() => {
    const changed: string[] = [];
    Reflect.set(window, "__canvasAttributeChanges", changed);
    const observer = new MutationObserver((records) => {
      for (const record of records) changed.push(`${(record.target as Element).className}: ${record.attributeName}`);
    });
    observer.observe(document.querySelector(".canvas-world")!, { attributes: true, subtree: true });
    observer.observe(document.querySelector("main.canvas")!, { attributes: true });
  });

  await zoomWithToolbar(page, "Zoom out", below);
  await expect.poll(() => playStates(page, "Home")).toEqual(["paused"]);
  await zoomWithToolbar(page, "Zoom in", atLeast);
  await expect.poll(() => playStates(page, "Home")).toEqual(["running"]);
  expect(await page.evaluate(() => Reflect.get(window, "__canvasAttributeChanges"))).toEqual([]);
});
