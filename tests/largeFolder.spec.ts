import { cpus, platform, release, totalmem } from "node:os";
import { rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { createDesignFolder } from "./support/designFolder.js";
import { largeDesignFolder, largeScreenHtml, tokensCss } from "./support/largeFolder.js";
import { startStudio } from "./support/studioProcess.js";

/**
 * Exercises a larger design folder and records what happens. It checks
 * behaviour only. The timings are recorded evidence, not
 * requirements: no latency threshold has been agreed.
 *
 * Set ACCESS_DESIGN_LARGE_SCREENS to change the screen count (default 240).
 * `pnpm test:large` runs it alone on one worker; `pnpm test` skips it and runs
 * the short form in `manyScreens.spec.ts`.
 */
const screenCount = Number(process.env.ACCESS_DESIGN_LARGE_SCREENS ?? "240");

test.setTimeout(300_000);

const since = (start: number): number => Math.round(performance.now() - start);

const viewTransform = (page: Page): Promise<string> =>
  page.locator(".canvas-world").evaluate((world: HTMLElement) => world.style.transform);

async function startFrames(page: Page): Promise<void> {
  await page.evaluate(() => {
    const record = { times: [] as number[], running: true };
    Reflect.set(window, "__frames", record);
    const step = (time: number): void => {
      record.times.push(time);
      if (record.running) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

async function stopFrames(page: Page): Promise<{ frames: number; medianMs: number; p95Ms: number; maxMs: number }> {
  const times = await page.evaluate(() => {
    const record = Reflect.get(window, "__frames") as { times: number[]; running: boolean };
    record.running = false;
    return record.times;
  });
  const intervals = times.slice(1).map((time, index) => time - (times[index] ?? time)).sort((a, b) => a - b);
  const at = (fraction: number): number => Math.round((intervals[Math.floor(fraction * (intervals.length - 1))] ?? 0) * 10) / 10;
  return { frames: times.length, medianMs: at(0.5), p95Ms: at(0.95), maxMs: at(1) };
}

/** Marks every rendered screen, so a later count shows how many were rendered again. */
async function markAllScreens(page: Page): Promise<void> {
  await page.evaluate(() => {
    for (const screen of Array.from(document.querySelectorAll("[data-ad-screen]"))) screen.setAttribute("data-test-mark", "");
  });
}

const unmarkedScreens = (page: Page): Promise<number> =>
  page.evaluate(() => document.querySelectorAll("[data-ad-screen]:not([data-test-mark])").length);

test(`follows changes in a folder of ${screenCount} screens and records timings`, async ({ page, browser }, testInfo) => {
  const fixture = await largeDesignFolder(screenCount);
  const folder = await createDesignFolder(fixture.files);
  const studio = await startStudio(folder.designDir);
  const requests = new Map<string, number>();
  page.on("request", (request) => {
    const { pathname } = new URL(request.url());
    requests.set(pathname, (requests.get(pathname) ?? 0) + 1);
  });
  const write = (relativePath: string, contents: string): Promise<void> =>
    writeFile(path.join(folder.designDir, relativePath), contents);

  try {
    // Open: every screen mounted and the first Fit applied.
    let start = performance.now();
    await page.goto(studio.url);
    await expect(page.locator("[data-ad-screen]")).toHaveCount(screenCount, { timeout: 120_000 });
    await expect.poll(() => viewTransform(page)).not.toBe("translate(0px, 0px) scale(1)");
    await page.evaluate(() => document.fonts.ready);
    const openMs = since(start);
    const view = await viewTransform(page);

    const counts = await page.evaluate(() => {
      const canvas = document.querySelector("main.canvas")!.getBoundingClientRect();
      const screens = Array.from(document.querySelectorAll("[data-ad-screen]"));
      const visible = screens.filter((screen) => {
        const box = screen.getBoundingClientRect();
        return box.right > canvas.left && box.left < canvas.right && box.bottom > canvas.top && box.top < canvas.bottom;
      }).length;
      return {
        mounted: screens.length,
        visible,
        domElements: document.getElementsByTagName("*").length,
        elementsPerScreen: screens[0]?.getElementsByTagName("*").length ?? 0,
        adoptedStyleSheets: document.adoptedStyleSheets.length,
      };
    });
    // Chrome can refuse part of a large burst of requests. No screen may fail to load because of it.
    await expect(page.locator("figure[aria-busy]")).toHaveCount(0);
    await expect(page.getByText(/Could not load/)).toHaveCount(0);
    // Screens share each version of a stylesheet: one request each, not one per screen.
    expect(requests.get("/design/shared/base.css")).toBe(1);
    expect(requests.get("/design/shared/tokens.css")).toBe(1);
    const zoom = await page.locator(".zoom-label").textContent();
    const fontRequests = requests.get("/design/shared/fonts/display.woff2") ?? 0;
    const imageRequests = [...requests].filter(([key]) => key.startsWith("/design/shared/images/")).reduce((n, [, c]) => n + c, 0);

    // Edit one screen in the middle of the folder.
    const middle = Math.floor(screenCount / 2);
    const middlePath = fixture.screenPaths[middle]!;
    const middleRoot = "../".repeat(middlePath.split("/").length - 1);
    await markAllScreens(page);
    start = performance.now();
    await write(middlePath, largeScreenHtml(middle, "Edited heading", middleRoot));
    await expect(page.getByRole("heading", { name: "Edited heading" })).toHaveCount(1);
    const oneScreenEditMs = since(start);
    const renderedAfterOneEdit = await unmarkedScreens(page);
    expect(renderedAfterOneEdit).toBe(1);

    // Edit the token sheet that every screen imports.
    await markAllScreens(page);
    start = performance.now();
    await write("shared/tokens.css", tokensCss("rgb(200, 30, 30)"));
    await page.waitForFunction(
      (count) =>
        Array.from(document.querySelectorAll("[data-ad-screen] h1")).filter(
          (heading) => getComputedStyle(heading).color === "rgb(200, 30, 30)",
        ).length === count,
      screenCount,
      { timeout: 120_000, polling: 50 },
    );
    const sharedStylesheetEditMs = since(start);
    const renderedAfterSharedEdit = await unmarkedScreens(page);
    expect(renderedAfterSharedEdit).toBe(screenCount);
    // Only the edited sheet has a new version.
    expect(requests.get("/design/shared/tokens.css")).toBe(2);
    expect(requests.get("/design/shared/base.css")).toBe(1);

    // Add a screen to the first page, then remove it.
    const addedPath = `screens/${fixture.pagePaths[0]}/screen-added.html`;
    start = performance.now();
    await write(addedPath, largeScreenHtml(0, "Added screen", "../".repeat(addedPath.split("/").length - 1)));
    await expect(page.getByRole("heading", { name: "Added screen" })).toHaveCount(1);
    const addScreenMs = since(start);
    start = performance.now();
    await rm(path.join(folder.designDir, addedPath));
    await expect(page.locator("[data-ad-screen]")).toHaveCount(screenCount);
    const removeScreenMs = since(start);

    // Live updates kept the view.
    expect(await viewTransform(page)).toBe(view);

    // Pan by dragging the background, then zoom with the wheel.
    const canvasBox = (await page.locator("main.canvas").boundingBox())!;
    const from = { x: canvasBox.x + canvasBox.width - 80, y: canvasBox.y + canvasBox.height - 120 };
    await startFrames(page);
    start = performance.now();
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - 400, from.y - 200, { steps: 40 });
    await page.mouse.up();
    const dragMs = since(start);
    const drag = await stopFrames(page);
    expect(await viewTransform(page)).not.toBe(view);

    await startFrames(page);
    start = performance.now();
    await page.keyboard.down("Control");
    for (let step = 0; step < 10; step += 1) await page.mouse.wheel(0, -100);
    await page.keyboard.up("Control");
    const wheelZoomMs = since(start);
    const wheelZoom = await stopFrames(page);

    const record = {
      fixture: fixture.description,
      environment: {
        platform: `${platform()} ${release()}`,
        cpu: `${cpus()[0]?.model ?? "unknown"} × ${cpus().length}`,
        memoryGiB: Math.round(totalmem() / 2 ** 30),
        node: process.version,
        browser: `${browser.browserType().name()} ${browser.version()}`,
        viewport: page.viewportSize(),
        workers: testInfo.config.workers,
      },
      open: { ms: openMs, zoom, ...counts, fontRequests, imageRequests },
      oneScreenEdit: { ms: oneScreenEditMs, screensRenderedAgain: renderedAfterOneEdit },
      sharedStylesheetEdit: { ms: sharedStylesheetEditMs, screensRenderedAgain: renderedAfterSharedEdit },
      addScreen: { ms: addScreenMs },
      removeScreen: { ms: removeScreenMs },
      dragPan: { ms: dragMs, pointerSteps: 40, ...drag },
      wheelZoom: { ms: wheelZoomMs, wheelSteps: 10, ...wheelZoom },
    };
    await testInfo.attach("large-folder-measurements.json", {
      body: JSON.stringify(record, null, 2),
      contentType: "application/json",
    });
    console.log(`LARGE_FOLDER_MEASUREMENTS ${JSON.stringify(record)}`);
  } finally {
    await studio.stop();
    await folder.dispose();
  }
});
