import { readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test as base, type Locator, type Page } from "@playwright/test";
import { canvasTransform } from "./support/canvasView.js";
import { createDesignFolder, type DisposableDesignFolder } from "./support/designFolder.js";
import { heightTag, screenFigure, screenHtml, widthTag } from "./support/screenSources.js";
import { runCli, startStudio } from "./support/studioProcess.js";

const size = [widthTag("360"), heightTag("420")];
const chooseSource = screenHtml({
  title: "Choose a space",
  meta: size,
  body: '<p>Choose</p><a href="start.html" data-access-design-link="start.html#top">Back to start</a>',
});

/** Screen links on two pages: Booking holds Start and Choose a space, Library holds List. */
const linkedFiles = {
  "screens/booking/start.html": screenHtml({
    title: "Start",
    meta: size,
    css: "div { padding: 16px; margin: 24px; }",
    body: `<div data-access-design-link="choose.html">Go to choose</div>
      <a href="../library/list.html" data-access-design-link="../library/list.html">Open library</a>`,
  }),
  "screens/booking/choose.html": chooseSource,
  "screens/library/list.html": screenHtml({
    title: "List",
    meta: size,
    body: '<button data-access-design-link="../booking/start.html">Book a desk</button>',
  }),
};

const test = base.extend<{ folder: DisposableDesignFolder }>({
  folder: [
    async ({ page }, use) => {
      const folder = await createDesignFolder(linkedFiles);
      const studio = await startStudio(folder.designDir);
      try {
        await page.goto(studio.url);
        await use(folder);
      } finally {
        await studio.stop();
        await folder.dispose();
      }
    },
    { auto: true },
  ],
});

function screenLink(page: Page, screen: string, name: string): Locator {
  return screenFigure(page, screen).getByRole("link", { name, exact: true });
}

function pageRow(page: Page, name: string): Locator {
  return page.getByRole("navigation", { name: "Folder pages" }).getByRole("button", { name, exact: true });
}

const focusedFigure = (page: Page): Locator => page.locator('figure[aria-current="true"]');
const message = "The linked screen is not available.";

test("a click follows a screen link to its target, which is highlighted and named in the URL", async ({ page }) => {
  await expect(page).toHaveURL(/#page=booking$/);
  await screenLink(page, "Start", "Go to choose").click();
  await expect(screenFigure(page, "Choose a space")).toHaveAttribute("aria-current", "true");
  await expect(screenFigure(page, "Choose a space")).toBeInViewport({ ratio: 0.99 });
  await expect(page).toHaveURL(/#page=booking&screen=screens\/booking\/choose\.html$/);
  await expect(page.getByRole("status")).toHaveCount(0);
});

test("a cross-page link switches page, and Back and Forward step through the followed screens", async ({ page }) => {
  await screenLink(page, "Start", "Go to choose").click();
  await expect(focusedFigure(page)).toHaveAccessibleName("Choose a space");
  await screenLink(page, "Choose a space", "Back to start").click();
  await expect(focusedFigure(page)).toHaveAccessibleName("Start");
  await screenLink(page, "Start", "Open library").click();
  await expect(pageRow(page, "Library, 1 screen")).toHaveAttribute("aria-current", "page");
  await expect(screenFigure(page, "List")).toHaveAttribute("aria-current", "true");
  await expect(page).toHaveURL(/#page=library&screen=screens\/library\/list\.html$/);

  await page.goBack();
  await expect(pageRow(page, "Booking, 2 screens")).toHaveAttribute("aria-current", "page");
  await expect(focusedFigure(page)).toHaveAccessibleName("Start");
  await page.goBack();
  await expect(focusedFigure(page)).toHaveAccessibleName("Choose a space");
  await page.goForward();
  await expect(focusedFigure(page)).toHaveAccessibleName("Start");
  await page.goForward();
  await expect(focusedFigure(page)).toHaveAccessibleName("List");
});

test("Tab reaches screen links, and Enter follows the focused one", async ({ page }) => {
  await page.getByRole("main", { name: "Canvas" }).focus();
  await page.keyboard.press("Tab");
  const back = screenLink(page, "Choose a space", "Back to start");
  await expect(back).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(focusedFigure(page)).toHaveAccessibleName("Start");
  await expect(page).toHaveURL(/#page=booking&screen=screens\/booking\/start\.html$/);

  await page.keyboard.press("Tab");
  await expect(screenLink(page, "Start", "Go to choose")).toBeFocused();
  await page.keyboard.press("Tab");
  await page.keyboard.press("Enter");
  await expect(screenFigure(page, "List")).toHaveAttribute("aria-current", "true");
  // Enter also follows a screen link that is a button.
  await screenFigure(page, "List").getByRole("button", { name: "Book a desk" }).focus();
  await page.keyboard.press("Enter");
  await expect(focusedFigure(page)).toHaveAccessibleName("Start");
  await page.goBack();
  await expect(focusedFigure(page)).toHaveAccessibleName("List");
});

test("a drag that starts on a screen link pans and does not follow it", async ({ page }) => {
  const link = screenLink(page, "Start", "Go to choose");
  await expect(link).toBeVisible();
  const before = await canvasTransform(page);
  const box = await link.boundingBox();
  if (!box) throw new Error("The screen link has no box.");
  const from = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x + 150, from.y + 80, { steps: 8 });
  await page.mouse.up();
  await expect.poll(() => canvasTransform(page)).not.toBe(before);
  await expect(focusedFigure(page)).toHaveCount(0);
  await expect(page).toHaveURL(/#page=booking$/);
  // A drag does not flash the screen links, also when it starts and ends on the empty canvas.
  expect(await page.locator("[data-ad-flash-screen-links]").count()).toBe(0);
  const canvasBox = await page.getByRole("main", { name: "Canvas" }).boundingBox();
  if (!canvasBox) throw new Error("The canvas has no box.");
  await page.mouse.move(canvasBox.x + 5, canvasBox.y + 5);
  await page.mouse.down();
  await page.mouse.move(canvasBox.x + 60, canvasBox.y + 40, { steps: 8 });
  await page.mouse.up();
  // A retrying assertion would pass after the flash ends, so count once.
  expect(await page.locator("[data-ad-flash-screen-links]").count()).toBe(0);
  // A click without a pointer, as assistive technology sends, still follows a link after a drag.
  await link.evaluate((element) => (element as HTMLElement).click());
  await expect(screenFigure(page, "Choose a space")).toHaveAttribute("aria-current", "true");
});

test("a click that misses a screen link marks all screen links, and the marks are gone after the flash ends", async ({ page }) => {
  const links = [screenLink(page, "Start", "Go to choose"), screenLink(page, "Start", "Open library"), screenLink(page, "Choose a space", "Back to start")];
  const outlines = (): Promise<string[]> =>
    Promise.all(links.map((link) => link.evaluate((element) => getComputedStyle(element).outlineStyle)));
  await expect(links[0]!).toBeVisible();
  expect(await outlines()).toEqual(["none", "none", "none"]);

  await screenFigure(page, "Choose a space").getByText("Choose", { exact: true }).click();
  await expect.poll(outlines).toEqual(["solid", "solid", "solid"]);
  // The click does not follow a link or move the view.
  await expect(focusedFigure(page)).toHaveCount(0);
  await expect(page).toHaveURL(/#page=booking$/);
  await expect.poll(outlines, { timeout: 3000 }).toEqual(["none", "none", "none"]);

  // A click on the empty canvas flashes again.
  await page.getByRole("main", { name: "Canvas" }).click({ position: { x: 5, y: 5 } });
  await expect.poll(outlines).toEqual(["solid", "solid", "solid"]);
});

test("a target removed during a live update makes the link unavailable, and following it keeps the view", async ({ page, folder }) => {
  const link = screenLink(page, "Start", "Go to choose");
  await expect(link).not.toHaveAttribute("data-ad-screen-link-unavailable");

  await rm(path.join(folder.designDir, "screens/booking/choose.html"));
  await expect(screenFigure(page, "Choose a space")).toHaveCount(0);
  await expect(link).toHaveAttribute("data-ad-screen-link-unavailable", "");
  await expect.poll(() => canvasTransform(page)).not.toBe("");
  const view = await canvasTransform(page);
  const url = page.url();

  await link.click();
  await expect(page.getByRole("status")).toHaveText(message);
  expect(await canvasTransform(page)).toBe(view);
  expect(page.url()).toBe(url);
  await expect(focusedFigure(page)).toHaveCount(0);

  // The target comes back, and the next navigation clears the message.
  await writeFile(path.join(folder.designDir, "screens/booking/choose.html"), chooseSource);
  await expect(link).not.toHaveAttribute("data-ad-screen-link-unavailable");
  await expect(page.getByRole("status")).toHaveText(message);
  await link.click();
  await expect(focusedFigure(page)).toHaveAccessibleName("Choose a space");
  await expect(page.getByRole("status")).toHaveCount(0);
});

base("in an export, a link to a screen the export left out is unavailable, and links between exported screens work", async ({ page }) => {
  const folder = await createDesignFolder(linkedFiles);
  try {
    const output = path.join(folder.projectDir, "flow.html");
    const result = await runCli(["export", "screens/booking/start.html", "List", "--output", output], folder.projectDir);
    expect(result.exitCode, result.stderr).toBe(0);
    expect(await readFile(output, "utf8")).not.toContain("Back to start");
    await page.goto(pathToFileURL(output).href);
    const url = page.url();
    const historyLength = await page.evaluate(() => window.history.length);

    const missing = screenLink(page, "Start", "Go to choose");
    await expect(missing).toHaveAttribute("data-ad-screen-link-unavailable", "");
    await missing.click();
    await expect(page.getByRole("status")).toHaveText(message);
    await expect(focusedFigure(page)).toHaveCount(0);

    await screenLink(page, "Start", "Open library").click();
    await expect(screenFigure(page, "List")).toHaveAttribute("aria-current", "true");
    await expect(page.getByRole("status")).toHaveCount(0);
    await screenFigure(page, "List").getByRole("button", { name: "Book a desk" }).click();
    await expect(focusedFigure(page)).toHaveAccessibleName("Start");
    // An embedded Studio makes no history entries.
    expect(await page.evaluate(() => window.history.length)).toBe(historyLength);
    expect(page.url()).toBe(url);
  } finally {
    await folder.dispose();
  }
});

base("in an export, screen links work when the host page stops clicks on links to other URLs, as a Notion HTML block does", async ({ page }) => {
  const folder = await createDesignFolder(linkedFiles);
  try {
    const output = path.join(folder.projectDir, "flow.html");
    const result = await runCli(["export", "screens/booking/start.html", "List", "--output", output], folder.projectDir);
    expect(result.exitCode, result.stderr).toBe(0);
    // Notion adds a capture listener to the document. It stops a click on a link to
    // another URL and asks to open that URL, and it lets fragment links through.
    await page.addInitScript(() => {
      document.addEventListener("click", (event) => {
        const link = event.target instanceof Element ? event.target.closest("a[href], area[href]") : null;
        if (!link || link.getAttribute("href")?.startsWith("#")) return;
        event.preventDefault();
        event.stopPropagation();
        document.documentElement.setAttribute("data-host-stopped-link", link.getAttribute("href") ?? "");
      }, true);
    });
    await page.goto(pathToFileURL(output).href);

    await screenLink(page, "Start", "Open library").click();
    await expect(screenFigure(page, "List")).toHaveAttribute("aria-current", "true");
    await expect(page.locator("html")).not.toHaveAttribute("data-host-stopped-link");
  } finally {
    await folder.dispose();
  }
});
