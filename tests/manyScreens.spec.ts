import { writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { createDesignFolder } from "./support/designFolder.js";
import { largeDesignFolder, largeScreenHtml } from "./support/largeFolder.js";
import { startStudio } from "./support/studioProcess.js";

/**
 * A short form of the large-folder flow in `largeFolder.spec.ts`, with the same
 * fixture at 20 screens. It checks behaviour only and records no timings.
 * `pnpm test:large` runs the full-size flow and records timings.
 */
const screenCount = 20;

const viewTransform = (page: Page): Promise<string> =>
  page.locator(".canvas-world").evaluate((world: HTMLElement) => world.style.transform);

/** Marks every rendered screen, so a later count shows how many were rendered again. */
async function markAllScreens(page: Page): Promise<void> {
  await page.evaluate(() => {
    for (const screen of Array.from(document.querySelectorAll("[data-ad-screen]"))) screen.setAttribute("data-test-mark", "");
  });
}

const unmarkedScreens = (page: Page): Promise<number> =>
  page.evaluate(() => document.querySelectorAll("[data-ad-screen]:not([data-test-mark])").length);

/** Counts the screens whose figure is not fully between the Pages panel, the window edge, and the toolbar. */
async function screensOutsideFit(page: Page): Promise<number> {
  const panel = (await page.getByRole("complementary", { name: "Page navigation" }).boundingBox())!;
  const toolbar = (await page.getByRole("toolbar", { name: "Canvas zoom controls" }).boundingBox())!;
  const window = page.viewportSize()!;
  return page.getByRole("main", { name: "Canvas" }).evaluate(
    (canvas, area) =>
      Array.from(canvas.querySelectorAll("figure")).filter((figure) => {
        const box = figure.getBoundingClientRect();
        return box.left <= area.left || box.right > area.right || box.top < 0 || box.bottom >= area.bottom;
      }).length,
    { left: panel.x + panel.width, right: window.width, bottom: toolbar.y },
  );
}

test(`lists, fits, and follows an edit in a folder of ${screenCount} screens`, async ({ page }) => {
  const fixture = await largeDesignFolder(screenCount);
  const folder = await createDesignFolder(fixture.files);
  const studio = await startStudio(folder.designDir);
  const navigation = page.getByRole("navigation", { name: "Folder pages" });

  try {
    await page.goto(studio.url);

    // Listing: the parent page, then two page folders of 15 and 5 screens, in path order.
    await expect(page.locator("[data-ad-screen]")).toHaveCount(screenCount);
    await expect
      .poll(() => navigation.locator("button.folder-row").evaluateAll((rows) => rows.map((row) => row.getAttribute("aria-label"))))
      .toEqual(["Project, 20 screens", "Area 000, 15 screens", "Area 001, 5 screens"]);
    await expect(navigation.locator("button.screen-row")).toHaveText(
      Array.from({ length: screenCount }, (_, index) => `Screen ${index}`),
    );

    // Fit: every screen is shown clear of the Pages panel and the toolbar.
    await expect.poll(() => screensOutsideFit(page)).toBe(0);
    const fitted = await viewTransform(page);
    await page.mouse.move(900, 400);
    await page.mouse.wheel(200, 150);
    await expect.poll(() => viewTransform(page)).not.toBe(fitted);
    await page.getByRole("toolbar", { name: "Canvas zoom controls" }).getByRole("button", { name: "Fit", exact: true }).click();
    expect(await viewTransform(page)).toBe(fitted);

    // One live update renders only the edited screen again and keeps the view.
    const middle = Math.floor(screenCount / 2);
    const middlePath = fixture.screenPaths[middle]!;
    const middleRoot = "../".repeat(middlePath.split("/").length - 1);
    await markAllScreens(page);
    await writeFile(path.join(folder.designDir, middlePath), largeScreenHtml(middle, "Edited heading", middleRoot));
    await expect(page.getByRole("heading", { name: "Edited heading" })).toHaveCount(1);
    expect(await unmarkedScreens(page)).toBe(1);
    expect(await viewTransform(page)).toBe(fitted);
  } finally {
    await studio.stop();
    await folder.dispose();
  }
});
