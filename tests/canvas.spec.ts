import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test as base, type Locator, type Page } from "@playwright/test";
import { createDesignFolder, snapshotTree, type DesignFiles, type DisposableDesignFolder } from "./support/designFolder.js";
import { frameSize, screenElement, screenFigure, screenHtml, widthTag, heightTag } from "./support/screenSources.js";
import { startStudio, type RunningStudio } from "./support/studioProcess.js";
import { comparisonDesignFiles } from "./support/visualReference.js";

/**
 * Canvas gestures and view controls, on the HTML-only comparison fixture
 * nested under one parent page, Sample: Booking (2 screens of 360 × 700),
 * Confirmation (1 of 360 × 700), and Library (1 of 860 × 760). Studio opens on
 * Sample, the first page, which shows all four screens. The default viewport
 * is 1280 × 720.
 */
interface OpenCanvas {
  folder: DisposableDesignFolder;
  studio: RunningStudio;
  /** File hashes taken before Studio started. */
  initialTree: Record<string, string>;
}

const test = base.extend<{ canvas: OpenCanvas }>({
  canvas: [
    async ({ page }, use) => {
      const folder = await createDesignFolder(await sampleDesignFiles());
      const initialTree = await snapshotTree(folder.designDir);
      const studio = await startStudio(folder.designDir);
      try {
        await page.goto(studio.url);
        await waitForScreens(page, 4);
        await use({ folder, studio, initialTree });
      } finally {
        await studio.stop();
        await folder.dispose();
      }
    },
    { auto: true },
  ],
});

/** The comparison fixture with its screens one folder deeper, in `screens/sample/`. */
async function sampleDesignFiles(): Promise<DesignFiles> {
  const files: DesignFiles = {};
  for (const [file, contents] of Object.entries(await comparisonDesignFiles())) {
    if (!file.startsWith("screens/")) {
      files[file] = contents;
      continue;
    }
    const text = typeof contents === "string" ? contents : contents.toString("utf8");
    const nested = text.replaceAll('href="../../shared/', 'href="../../../shared/');
    files[file.replace(/^screens\//, "screens/sample/")] = nested;
  }
  return files;
}

async function waitForScreens(page: Page, count: number): Promise<void> {
  await expect(page.locator("[data-ad-screen]")).toHaveCount(count);
  await page.evaluate(() => document.fonts.ready);
}

const canvasElement = (page: Page): Locator => page.getByRole("main", { name: "Canvas" });
const zoomLabel = (page: Page): Locator => page.getByRole("toolbar", { name: "Canvas zoom controls" }).locator(".zoom-label");
const toolbarButton = (page: Page, name: string): Locator =>
  page.getByRole("toolbar", { name: "Canvas zoom controls" }).getByRole("button", { name, exact: true });
const navigationButton = (page: Page, name: string): Locator =>
  page.getByRole("navigation", { name: "Folder pages" }).getByRole("button", { name, exact: true });

type Box = { x: number; y: number; width: number; height: number };

async function figureBoxes(page: Page): Promise<Record<string, Box>> {
  return canvasElement(page).evaluate((canvas) => {
    const boxes: Record<string, Box> = {};
    for (const figure of Array.from(canvas.querySelectorAll("figure"))) {
      const { x, y, width, height } = figure.getBoundingClientRect();
      boxes[figure.querySelector("figcaption span")?.textContent ?? ""] = { x, y, width, height };
    }
    return boxes;
  });
}

function shifted(boxes: Record<string, Box>, dx: number, dy: number): Record<string, Box> {
  return Object.fromEntries(Object.entries(boxes).map(([name, box]) => [name, { ...box, x: box.x + dx, y: box.y + dy }]));
}

function expectBoxesClose(actual: Record<string, Box>, expected: Record<string, Box>): void {
  expect(Object.keys(actual)).toEqual(Object.keys(expected));
  for (const [name, box] of Object.entries(expected)) {
    for (const key of ["x", "y", "width", "height"] as const) {
      expect(actual[name]![key], `${name} ${key}`).toBeCloseTo(box[key], 3);
    }
  }
}

async function drag(page: Page, from: { x: number; y: number }, by: { x: number; y: number }): Promise<void> {
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + by.x, from.y + by.y, { steps: 8 });
  await page.mouse.up();
}

async function centreOf(locator: Locator): Promise<{ x: number; y: number }> {
  const box = await locator.boundingBox();
  if (!box) throw new Error("No box");
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

function hitAt(page: Page, point: { x: number; y: number }) {
  return page.evaluate(({ x, y }) => {
    const element = document.elementFromPoint(x, y);
    return { tag: element?.tagName, text: element?.textContent?.trim(), inScreen: Boolean(element?.closest("[data-ad-screen]")) };
  }, point);
}

test("fits every screen clear of the Pages panel and the toolbar when Studio opens", async ({ page }) => {
  // Fit: the widest extent is 40..2250 canvas pixels; the area right of the panel is 970 pixels wide.
  await expect(zoomLabel(page)).toHaveText("44%");
  const panel = await page.getByRole("complementary", { name: "Page navigation" }).boundingBox();
  const toolbar = await page.getByRole("toolbar", { name: "Canvas zoom controls" }).boundingBox();
  for (const [name, box] of Object.entries(await figureBoxes(page))) {
    expect(box.x, name).toBeGreaterThan(panel!.x + panel!.width);
    expect(box.x + box.width, name).toBeLessThanOrEqual(1280);
    expect(box.y + box.height, name).toBeLessThan(toolbar!.y);
  }
});

test("pans by dragging the background or a screen body; screens never move and no file changes", async ({ page, canvas }) => {
  const before = await figureBoxes(page);
  const sizesBefore = await frameSize(page, "Foundations");
  const url = page.url();

  // The background below the screens.
  const background = { x: 900, y: 560 };
  expect(await hitAt(page, background)).toMatchObject({ tag: "MAIN" });
  await drag(page, background, { x: -120, y: 60 });
  expectBoxesClose(await figureBoxes(page), shifted(before, -120, 60));

  // A drag that starts on a heading inside a screen also pans.
  const heading = screenElement(page, "Reserve a desk").getByRole("heading", { name: /Make yourself/ });
  await drag(page, await centreOf(heading), { x: 200, y: -40 });
  expectBoxesClose(await figureBoxes(page), shifted(before, 80, 20));

  // Panning changes the view only: zoom, frame sizes, the URL, and the files stay the same.
  await expect(zoomLabel(page)).toHaveText("44%");
  expect(await frameSize(page, "Foundations")).toEqual(sizesBefore);
  expect(page.url()).toBe(url);
  expect(await snapshotTree(canvas.folder.designDir)).toEqual(canvas.initialTree);
});

test("zooms out and in about the canvas centre, within 15% to 200%, without resizing screens", async ({ page }) => {
  const before = await figureBoxes(page);
  const zoom = before["Foundations"]!.width / 860;

  await toolbarButton(page, "Zoom in").click();
  await expect(zoomLabel(page)).toHaveText(`${Math.round(zoom * 1.2 * 100)}%`);
  const zoomedIn = await figureBoxes(page);
  expect(zoomedIn["Foundations"]!.width).toBeCloseTo(860 * zoom * 1.2, 3);
  // The canvas centre stays in place.
  const centre = { x: 640, y: 360 };
  const canvasPointBefore = (centre.x - before["Foundations"]!.x) / zoom;
  const canvasPointAfter = (centre.x - zoomedIn["Foundations"]!.x) / (zoom * 1.2);
  expect(canvasPointAfter).toBeCloseTo(canvasPointBefore, 3);

  await toolbarButton(page, "Zoom out").click();
  expectBoxesClose(await figureBoxes(page), before);

  for (let step = 0; step < 12; step++) await toolbarButton(page, "Zoom in").click();
  await expect(zoomLabel(page)).toHaveText("200%");
  for (let step = 0; step < 20; step++) await toolbarButton(page, "Zoom out").click();
  await expect(zoomLabel(page)).toHaveText("15%");

  // Zoom magnifies the authored layout; the frame keeps its declared size.
  expect(await frameSize(page, "Foundations")).toEqual({ width: 860, height: 760 });
});

test("Fit restores the fitted view after panning and zooming", async ({ page }) => {
  const fitted = await figureBoxes(page);
  await toolbarButton(page, "Zoom in").click();
  await drag(page, { x: 900, y: 600 }, { x: 150, y: -80 });
  await toolbarButton(page, "Fit").click();
  await expect(zoomLabel(page)).toHaveText("44%");
  expectBoxesClose(await figureBoxes(page), fitted);
});

test("opening and closing the Pages panel leaves pan and zoom exactly unchanged", async ({ page }) => {
  await drag(page, { x: 900, y: 600 }, { x: -70, y: 30 });
  await toolbarButton(page, "Zoom in").click();
  const before = await figureBoxes(page);
  const label = await zoomLabel(page).textContent();

  const toggle = page.getByRole("button", { name: "Collapse pages panel" });
  await expect(toggle).toHaveAttribute("aria-expanded", "true");
  await toggle.click();
  const expand = page.getByRole("button", { name: "Expand pages panel" });
  await expect(expand).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByRole("navigation", { name: "Folder pages" })).toBeHidden();
  expect((await page.getByRole("complementary", { name: "Page navigation" }).boundingBox())?.width).toBe(40);
  expect(await figureBoxes(page)).toEqual(before);

  await expand.click();
  await expect(page.getByRole("navigation", { name: "Folder pages" })).toBeVisible();
  expect(await figureBoxes(page)).toEqual(before);
  await expect(zoomLabel(page)).toHaveText(label!);
});

test("focuses a screen centred right of the panel at no more than 100%", async ({ page }) => {
  await navigationButton(page, "Foundations").click();
  await expect(screenFigure(page, "Foundations")).toHaveAttribute("aria-current", "true");
  // The area right of the panel is 970 × 540 from (260, 90). The frame with its label is 860 × 793.
  await expect(zoomLabel(page)).toHaveText("68%");
  const box = (await figureBoxes(page))["Foundations"]!;
  expect(box.x + box.width / 2).toBeCloseTo(260 + 970 / 2, 3);
  expect(box.y + box.height / 2).toBeCloseTo(90 + 540 / 2, 3);

  // Focus does not change the chosen page when the screen is on it.
  await expect(navigationButton(page, "Sample, 4 screens")).toHaveAttribute("aria-current", "page");
});

test("Fit uses the space of the closed panel", async ({ page }) => {
  await page.getByRole("button", { name: "Collapse pages panel" }).click();
  await expect(zoomLabel(page)).toHaveText("44%");
  await toolbarButton(page, "Fit").click();
  // The area now starts 50 pixels from the left and is 1180 pixels wide.
  await expect(zoomLabel(page)).toHaveText("53%");
  const boxes = Object.values(await figureBoxes(page));
  const left = Math.min(...boxes.map((box) => box.x));
  const right = Math.max(...boxes.map((box) => box.x + box.width));
  expect((left + right) / 2).toBeCloseTo(50 + 1180 / 2, 3);
});

test.describe("in a viewport larger than the screen", () => {
  test.use({ viewport: { width: 1600, height: 1200 } });

  test("Fit and focus never magnify beyond 100%", async ({ page }) => {
    await navigationButton(page, "Booking, 2 screens").click();
    await navigationButton(page, "Choose a space").click();
    await expect(zoomLabel(page)).toHaveText("100%");
    expect((await figureBoxes(page))["Choose a space"]!.width).toBe(360);
  });
});

// A phone in landscape can be about 400px high, so the page must not have a minimum height.
for (const viewport of [
  { name: "phone in landscape", width: 874, height: 402 },
  { name: "phone in portrait", width: 402, height: 755 },
  { name: "narrow phone", width: 320, height: 568 },
]) {
  test(`shows the zoom controls at the bottom of a ${viewport.name}`, async ({ page }) => {
    // Studio fits the view again on resize. Wait for it, so the zoom label below is the fitted one.
    const resized = page.evaluate(
      () => new Promise<void>((resolve) => window.addEventListener("resize", () => requestAnimationFrame(() => resolve()), { once: true })),
    );
    await page.setViewportSize(viewport);
    await resized;
    const toolbarBox = (await page.getByRole("toolbar", { name: "Canvas zoom controls" }).boundingBox())!;

    expect(await page.evaluate(() => document.documentElement.scrollHeight)).toBe(viewport.height);
    expect(toolbarBox.y).toBeGreaterThan(viewport.height / 2);
    expect(toolbarBox.y + toolbarBox.height).toBeLessThanOrEqual(viewport.height);
    expect(toolbarBox.x).toBeGreaterThanOrEqual(0);
    expect(toolbarBox.x + toolbarBox.width).toBeLessThanOrEqual(viewport.width);
    const fitZoom = await zoomLabel(page).textContent();
    await toolbarButton(page, "Zoom in").click();
    await expect(zoomLabel(page)).not.toHaveText(fitZoom!);
  });
}

test("pressing the canvas or Escape clears the focused screen without changing the view", async ({ page }) => {
  await navigationButton(page, "Reserve a desk").click();
  await expect(screenFigure(page, "Reserve a desk")).toHaveAttribute("aria-current", "true");
  const focusedView = await figureBoxes(page);

  await page.mouse.click(1200, 680);
  await expect(page.locator('figure[aria-current="true"]')).toHaveCount(0);
  await expect(navigationButton(page, "Reserve a desk")).not.toHaveAttribute("aria-current");
  expect(await figureBoxes(page)).toEqual(focusedView);

  // Keyboard focus stays on the Pages panel button after the click.
  await navigationButton(page, "Reserve a desk").click();
  await expect(navigationButton(page, "Reserve a desk")).toBeFocused();
  await expect(screenFigure(page, "Reserve a desk")).toHaveAttribute("aria-current", "true");
  const panelFocusView = await figureBoxes(page);
  await page.keyboard.press("ArrowLeft");
  expect(await figureBoxes(page)).toEqual(panelFocusView);
  await page.keyboard.press("Escape");
  await expect(page.locator('figure[aria-current="true"]')).toHaveCount(0);
  await expect(navigationButton(page, "Reserve a desk")).not.toHaveAttribute("aria-current");

  await navigationButton(page, "Reserve a desk").click();
  await canvasElement(page).focus();
  await page.keyboard.press("Escape");
  await expect(page.locator('figure[aria-current="true"]')).toHaveCount(0);
});

test("pans with the wheel and arrow keys, and zooms with Ctrl and the wheel", async ({ page }) => {
  const before = await figureBoxes(page);
  await page.mouse.move(900, 600);
  await page.mouse.wheel(30, 50);
  await expect.poll(async () => (await figureBoxes(page))["Foundations"]!.x).toBeCloseTo(before["Foundations"]!.x - 30, 3);
  expectBoxesClose(await figureBoxes(page), shifted(before, -30, -50));

  await canvasElement(page).focus();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("ArrowUp");
  expectBoxesClose(await figureBoxes(page), shifted(before, 10, -10));

  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -10);
  await page.keyboard.up("Control");
  await expect(zoomLabel(page)).toHaveText("46%");
});

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true });

  test("a two-finger pinch zooms around the fingers, and the finger that stays pans", async ({ page }) => {
    const before = await figureBoxes(page);
    const zoom = before["Foundations"]!.width / 860;
    const cdp = await page.context().newCDPSession(page);
    const touch = (type: "touchStart" | "touchMove" | "touchEnd", points: { x: number; y: number; id: number }[]) =>
      cdp.send("Input.dispatchTouchEvent", { type, touchPoints: points });

    // The fingers move apart from 200 to 400 pixels around the fixed midpoint (600, 400).
    await touch("touchStart", [{ x: 500, y: 400, id: 1 }]);
    await touch("touchStart", [{ x: 500, y: 400, id: 1 }, { x: 700, y: 400, id: 2 }]);
    for (let step = 1; step <= 10; step++) {
      await touch("touchMove", [{ x: 500 - step * 10, y: 400, id: 1 }, { x: 700 + step * 10, y: 400, id: 2 }]);
    }
    await expect(zoomLabel(page)).toHaveText(`${Math.round(zoom * 2 * 100)}%`);
    const pinched = await figureBoxes(page);
    expect(pinched["Foundations"]!.width).toBeCloseTo(860 * zoom * 2, 3);
    // The canvas point under the midpoint stays under it.
    const canvasPointBefore = (600 - before["Foundations"]!.x) / zoom;
    const canvasPointAfter = (600 - pinched["Foundations"]!.x) / (zoom * 2);
    expect(canvasPointAfter).toBeCloseTo(canvasPointBefore, 3);

    // A touch end lists the fingers that lift. The first finger lifts, and the second drags down.
    await touch("touchEnd", [{ x: 400, y: 400, id: 1 }]);
    await touch("touchMove", [{ x: 800, y: 430, id: 2 }]);
    await touch("touchEnd", []);
    expectBoxesClose(await figureBoxes(page), shifted(pinched, 0, 30));
    await expect(zoomLabel(page)).toHaveText(`${Math.round(zoom * 2 * 100)}%`);
  });
});

test("pans and zooms without changing an attribute that design selectors can match", async ({ page }) => {
  // A design rule such as `[style*="--k:0"] span` makes the browser check the
  // whole canvas again when an ancestor of the screens changes its style attribute.
  await page.evaluate(() => {
    const changed: string[] = [];
    Reflect.set(window, "__canvasAttributeChanges", changed);
    const observer = new MutationObserver((records) => {
      for (const record of records) changed.push(`${(record.target as Element).className}: ${record.attributeName}`);
    });
    for (const element of [document.querySelector("main.canvas"), document.querySelector(".canvas-world")]) {
      observer.observe(element!, { attributes: true });
    }
  });
  const before = await figureBoxes(page);
  await drag(page, { x: 900, y: 600 }, { x: -60, y: -30 });
  await page.mouse.wheel(30, 50);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -10);
  await page.keyboard.up("Control");
  await toolbarButton(page, "Zoom in").click();
  await expect(zoomLabel(page)).not.toHaveText("44%");
  expect((await figureBoxes(page))["Foundations"]!.x).not.toBeCloseTo(before["Foundations"]!.x, 0);
  expect(await page.evaluate(() => Reflect.get(window, "__canvasAttributeChanges"))).toEqual([]);
});

test("internal elements stay targetable through the final frames after pan, zoom, and focus", async ({ page, canvas }) => {
  await drag(page, { x: 900, y: 600 }, { x: -60, y: -30 });
  await toolbarButton(page, "Zoom in").click();
  await navigationButton(page, "You're booked").click();

  const screen = screenElement(page, "You're booked");
  const heading = screen.getByRole("heading", { name: /Your desk/ });
  const button = screen.getByRole("button", { name: "Add to calendar" });
  expect(await hitAt(page, await centreOf(heading))).toEqual({ tag: "H1", text: "Your deskis waiting.", inScreen: true });
  expect(await hitAt(page, await centreOf(button))).toEqual({ tag: "BUTTON", text: "Add to calendar", inScreen: true });

  // A click without movement reaches the internal element and does not pan or navigate.
  const view = await figureBoxes(page);
  const clicked = page.evaluate(
    () =>
      new Promise<string>((resolve) =>
        document.addEventListener("click", (event) => resolve((event.target as Element).tagName), { once: true, capture: true }),
      ),
  );
  await button.click();
  expect(await clicked).toBe("BUTTON");
  expect(await figureBoxes(page)).toEqual(view);
  // The click clears the focused screen, so the URL names only the page.
  await expect(page.locator('figure[aria-current="true"]')).toHaveCount(0);
  expect(page.url()).toBe(`${canvas.studio.url}#page=sample`);
  expect(await snapshotTree(canvas.folder.designDir)).toEqual(canvas.initialTree);
});

test("focuses a screen that was hidden by its size after it loads again, not its earlier size", async ({ page, canvas }) => {
  await navigationButton(page, "Booking, 2 screens").click();
  await expect(page.locator("[data-ad-screen]")).toHaveCount(2);
  // The hidden screen changes size on disk.
  const foundationsPath = path.join(canvas.folder.designDir, "screens/sample/library/foundations.html");
  const source = await readFile(foundationsPath, "utf8");
  await writeFile(foundationsPath, source.replace('content="860"', 'content="500"').replace('content="760"', 'content="400"'));

  // Click at once, before the change reaches the data of the Pages panel.
  await navigationButton(page, "Foundations").click();
  await expect(screenFigure(page, "Foundations").locator("figcaption")).toHaveText("Foundations500 × 400");
  // 500 × 433 with its label fits the 970 × 540 area at 100%; the earlier 860 × 760 would give 68%.
  await expect(zoomLabel(page)).toHaveText("100%");
  const box = (await figureBoxes(page))["Foundations"]!;
  expect(box.x + box.width / 2).toBeCloseTo(260 + 970 / 2, 3);
});

test("labels each screen with its name and resolved size", async ({ page }) => {
  const folder = await createDesignFolder({
    "screens/one.html": screenHtml({ title: "One", meta: [widthTag("390"), heightTag("844")] }),
  });
  const studio = await startStudio(folder.designDir);
  try {
    await page.goto(studio.url);
    await waitForScreens(page, 1);
    await expect(screenFigure(page, "One").locator("figcaption")).toHaveText("One390 × 844");
  } finally {
    await studio.stop();
    await folder.dispose();
  }
});
