import { expect, test as base, type Page } from "@playwright/test";
import { createDesignFolder, snapshotTree, type DisposableDesignFolder } from "./support/designFolder.js";
import { heightTag, screenFigure, screenHtml, widthTag } from "./support/screenSources.js";
import { startViewer } from "./support/viewerProcess.js";

/**
 * A multi-screen design folder. Its files are listed out of order on purpose:
 * the viewer must order screens and pages by path, not by creation order,
 * title, or a registry.
 */
const browseFiles = {
  "screens/library/foundations.html": screenHtml({
    title: "Foundations",
    meta: [widthTag("860"), heightTag("760")],
  }),
  // Root-level screen without a title: the filename gives its name.
  "screens/standalone_notes.html": screenHtml({ meta: [widthTag("1200"), heightTag("700")] }),
  "screens/booking/reserve.html": screenHtml({
    title: "Reserve a desk",
    // The frame bounds come from CSS, so placement must use the resolved size.
    css: "body { width: 400px; height: 700px; margin: 0; }",
  }),
  "screens/booking-flow/overview.html": screenHtml({ title: "Flow overview", meta: [widthTag("500")] }),
  "screens/confirmation/confirmed.html": screenHtml({
    title: "You're booked",
    meta: [widthTag("360"), heightTag("700")],
  }),
  "screens/booking/mobile/a-start.html": screenHtml({ meta: [widthTag("390"), heightTag("844")] }),
  "screens/about.html": screenHtml({ title: "About", meta: [widthTag("600"), heightTag("400")] }),
  "screens/booking/choose.html": screenHtml({
    title: "Choose a space",
    meta: [widthTag("360"), heightTag("700")],
  }),
  // Files that are not HTML screens, and resources outside the screens folder.
  "screens/booking/notes.txt": "Not a screen.",
  "shared/theme.css": "body { margin: 0; }",
  // A registry with other names, order, and coordinates. The viewer must ignore it.
  "workspace.json": JSON.stringify({
    frames: [
      { file: "screens/about.html", name: "Registry name", x: 900, y: 900, width: 100, height: 100 },
      { file: "screens/booking/choose.html", x: 3000, y: 10 },
    ],
  }),
};
const emptyFolders = ["screens/drafts"];

/** Every test opens the viewer on a fresh copy of the folder. */
const test = base.extend<{ folder: DisposableDesignFolder }>({
  folder: [
    async ({ page }, use) => {
      const folder = await createDesignFolder(browseFiles, emptyFolders);
      const viewer = await startViewer(folder.designDir);
      try {
        await page.goto(viewer.url);
        await use(folder);
      } finally {
        await viewer.stop();
        await folder.dispose();
      }
    },
    { auto: true },
  ],
});

function pagesNavigation(page: Page) {
  return page.getByRole("navigation", { name: "Folder pages" });
}

function pageRow(page: Page, name: string) {
  return pagesNavigation(page).getByRole("button", { name, exact: true });
}

/**
 * Reads the position and width of every shown screen in canvas pixels, in
 * document order. On-screen boxes are converted back through the current pan
 * and zoom: the canvas origin is the top-left of the zero-sized world layer,
 * and the scale is the ratio of a figure's on-screen and layout widths.
 */
async function placements(page: Page): Promise<{ name: string; x: number; y: number; width: number }[]> {
  return page.getByRole("main", { name: "Canvas" }).evaluate((canvas) => {
    const origin = canvas.querySelector(".canvas-world")!.getBoundingClientRect();
    const round = (value: number): number => Math.round(value * 100) / 100;
    return Array.from(canvas.querySelectorAll("figure"), (figure) => {
      const box = figure.getBoundingClientRect();
      const scale = box.width / figure.offsetWidth;
      return {
        name: figure.querySelector("figcaption span")?.textContent ?? "",
        x: round((box.x - origin.x) / scale),
        y: round((box.y - origin.y) / scale),
        width: round(box.width / scale),
      };
    });
  });
}

test("discovers every HTML screen and lists folders as pages in path order", async ({ page, folder }) => {
  await expect(pagesNavigation(page)).toMatchAriaSnapshot(`
    - navigation "Folder pages":
      - button "All pages, 8 screens"
      - button "Booking, 3 screens"
      - button "Choose a space"
      - button "Reserve a desk"
      - button "Mobile, 1 screen"
      - button "A start"
      - button "Booking flow, 1 screen"
      - button "Flow overview"
      - button "Confirmation, 1 screen"
      - button "You're booked"
      - button "Drafts, 0 screens"
      - button "Library, 1 screen"
      - button "Foundations"
      - button "Uncategorized, 2 screens"
      - button "About"
      - button "Standalone notes"
  `);
  await expect(pagesNavigation(page).getByRole("button")).toHaveCount(16);

  // Normalized relative paths identify screens.
  await expect(pageRow(page, "Choose a space")).toHaveAttribute("title", "screens/booking/choose.html");
  await expect(pageRow(page, "A start")).toHaveAttribute("title", "screens/booking/mobile/a-start.html");

  // A nested page is indented below its parent.
  const parent = await pagesNavigation(page).getByText("Booking", { exact: true }).boundingBox();
  const nested = await pagesNavigation(page).getByText("Mobile", { exact: true }).boundingBox();
  expect(nested!.x).toBeGreaterThan(parent!.x);

  const initialTree = await snapshotTree(folder.designDir);
  await pageRow(page, "Booking, 3 screens").click();
  await pageRow(page, "Foundations").click();
  expect(await snapshotTree(folder.designDir)).toEqual(initialTree);
});

test("groups screens by folder and places them in one row from path order and frame bounds", async ({ page }) => {
  await expect(page.getByRole("main", { name: "Canvas" })).toMatchAriaSnapshot(`
    - main "Canvas":
      - region "Booking":
        - figure "Choose a space"
        - figure "Reserve a desk"
      - region "Booking / Mobile":
        - figure "A start"
      - region "Booking flow":
        - figure "Flow overview"
      - region "Confirmation":
        - figure "You're booked"
      - region "Library":
        - figure "Foundations"
      - region "Uncategorized":
        - figure "About"
        - figure "Standalone notes"
  `);
  await expect(page.getByRole("region")).toHaveCount(6);

  // Screens start at (40, 70) and are separated by 90 canvas pixels, within and between pages.
  await expect.poll(() => placements(page)).toEqual([
    { name: "Choose a space", x: 40, y: 70, width: 360 },
    { name: "Reserve a desk", x: 490, y: 70, width: 400 },
    { name: "A start", x: 980, y: 70, width: 390 },
    { name: "Flow overview", x: 1460, y: 70, width: 500 },
    { name: "You're booked", x: 2050, y: 70, width: 360 },
    { name: "Foundations", x: 2500, y: 70, width: 860 },
    { name: "About", x: 3450, y: 70, width: 600 },
    { name: "Standalone notes", x: 4140, y: 70, width: 1200 },
  ]);
});

test("filters a page with its descendants and shows root-level screens as Uncategorized", async ({ page }) => {
  await expect(pageRow(page, "All pages, 8 screens")).toHaveAttribute("aria-current", "page");

  await pageRow(page, "Booking, 3 screens").click();
  await expect(pageRow(page, "Booking, 3 screens")).toHaveAttribute("aria-current", "page");
  await expect(pageRow(page, "All pages, 8 screens")).not.toHaveAttribute("aria-current");
  // Placement is derived again for the shown screens.
  await expect.poll(() => placements(page)).toEqual([
    { name: "Choose a space", x: 40, y: 70, width: 360 },
    { name: "Reserve a desk", x: 490, y: 70, width: 400 },
    { name: "A start", x: 980, y: 70, width: 390 },
  ]);
  // As in the prototype, page groups are labelled on the canvas only for All pages.
  await expect(page.getByRole("region", { name: "Booking / Mobile" })).toBeAttached();
  await expect(page.getByRole("main", { name: "Canvas" }).getByText("Booking / Mobile")).toHaveCount(0);

  // Uncategorized holds only the root-level screens, not every descendant of the screens folder.
  await pageRow(page, "Uncategorized, 2 screens").click();
  await expect.poll(() => placements(page)).toEqual([
    { name: "About", x: 40, y: 70, width: 600 },
    { name: "Standalone notes", x: 730, y: 70, width: 1200 },
  ]);

  await pageRow(page, "Drafts, 0 screens").click();
  await expect(page.getByRole("figure")).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveText("No screens on this page.Add an HTML file to this folder to see it here.");

  await pageRow(page, "All pages, 8 screens").click();
  await expect(page.getByRole("figure")).toHaveCount(8);
  await expect(page.getByRole("main", { name: "Canvas" }).getByText("Booking / Mobile")).toBeVisible();
});

test("focuses a screen from navigation and switches to its page when it is filtered out", async ({ page }) => {
  const foundations = screenFigure(page, "Foundations");

  await pageRow(page, "Foundations").click();
  await expect(foundations).toHaveAttribute("aria-current", "true");
  await expect(foundations).toBeInViewport({ ratio: 0.99 });
  await expect(pageRow(page, "Foundations")).toHaveAttribute("aria-current", "true");
  await expect(pageRow(page, "All pages, 8 screens")).toHaveAttribute("aria-current", "page");

  await pageRow(page, "Booking, 3 screens").click();
  await pageRow(page, "Standalone notes").click();
  await expect(pageRow(page, "Uncategorized, 2 screens")).toHaveAttribute("aria-current", "page");
  await expect(screenFigure(page, "Standalone notes")).toHaveAttribute("aria-current", "true");
  await expect(screenFigure(page, "Standalone notes")).toBeInViewport({ ratio: 0.99 });
  await expect(screenFigure(page, "About")).not.toHaveAttribute("aria-current");

  // Choosing a page clears the focused screen.
  await pageRow(page, "All pages, 8 screens").click();
  await expect(page.locator('figure[aria-current="true"]')).toHaveCount(0);
});
