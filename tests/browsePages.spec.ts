import { expect, test as base, type Page } from "@playwright/test";
import { createDesignFolder, snapshotTree, type DesignFiles, type DisposableDesignFolder } from "./support/designFolder.js";
import { heightTag, screenFigure, screenHtml, widthTag } from "./support/screenSources.js";
import { canvasTransform } from "./support/canvasView.js";
import { startStudio } from "./support/studioProcess.js";

/**
 * A multi-screen design folder. Its files are listed out of order on purpose:
 * Studio must order screens and pages by path, not by creation order,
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
  // A registry with other names, order, and coordinates. Studio must ignore it.
  "registry.json": JSON.stringify({
    frames: [
      { file: "screens/about.html", name: "Registry name", x: 900, y: 900, width: 100, height: 100 },
      { file: "screens/booking/choose.html", x: 3000, y: 10 },
    ],
  }),
};
const browseEmptyFolders = ["screens/drafts"];

/** Every test opens Studio on a fresh copy of the folder. `files` and `emptyFolders` replace the browse folder. */
const test = base.extend<{ files: DesignFiles; emptyFolders: string[]; folder: DisposableDesignFolder }>({
  files: [browseFiles, { option: true }],
  emptyFolders: [browseEmptyFolders, { option: true }],
  folder: [
    async ({ page, files, emptyFolders }, use) => {
      const folder = await createDesignFolder(files, emptyFolders);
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
      - button "Screens in Booking" [expanded]
      - button "Booking, 3 screens"
      - button "Choose a space"
      - button "Reserve a desk"
      - button "Screens in Mobile" [expanded]
      - button "Mobile, 1 screen"
      - button "A start"
      - button "Screens in Booking flow" [expanded]
      - button "Booking flow, 1 screen"
      - button "Flow overview"
      - button "Screens in Confirmation" [expanded]
      - button "Confirmation, 1 screen"
      - button "You're booked"
      - button "Drafts, 0 screens"
      - button "Screens in Library" [expanded]
      - button "Library, 1 screen"
      - button "Foundations"
      - button "Screens in Uncategorized" [expanded]
      - button "Uncategorized, 2 screens"
      - button "About"
      - button "Standalone notes"
  `);
  // Drafts has no screens, so it has no screen list to collapse.
  await expect(pagesNavigation(page).getByRole("button")).toHaveCount(21);

  // Normalized relative paths identify screens.
  await expect(pageRow(page, "Choose a space")).toHaveAttribute("title", "screens/booking/choose.html");
  await expect(pageRow(page, "A start")).toHaveAttribute("title", "screens/booking/mobile/a-start.html");

  // The arrow comes before the folder icon, and names line up with or without an arrow.
  const box = async (name: string) => (await pagesNavigation(page).getByText(name, { exact: true }).boundingBox())!;
  const arrow = (await pageRow(page, "Screens in Booking").boundingBox())!;
  const folderIcon = (await pageRow(page, "Booking, 3 screens").locator(".folder-icon").boundingBox())!;
  expect(arrow.x + arrow.width).toBeLessThanOrEqual(folderIcon.x + 4);
  expect((await box("Drafts")).x).toBe((await box("Booking flow")).x);

  // A nested page is indented below its parent.
  const parent = await pagesNavigation(page).getByText("Booking", { exact: true }).boundingBox();
  const nested = await pagesNavigation(page).getByText("Mobile", { exact: true }).boundingBox();
  expect(nested!.x).toBeGreaterThan(parent!.x);

  const initialTree = await snapshotTree(folder.designDir);
  await pageRow(page, "Booking, 3 screens").click();
  await pageRow(page, "Foundations").click();
  expect(await snapshotTree(folder.designDir)).toEqual(initialTree);
});

test("collapses a page's screen list without changing the view, and keeps the choice after a reload", async ({ page }) => {
  const bookingList = pageRow(page, "Screens in Booking");
  await pageRow(page, "Library, 1 screen").click();
  await pageRow(page, "Foundations").click();
  await expect(screenFigure(page, "Foundations")).toBeInViewport({ ratio: 0.99 });
  const view = await placements(page);
  const transform = await canvasTransform(page);

  await bookingList.click();
  await expect(bookingList).toHaveAttribute("aria-expanded", "false");
  // The page row and its count stay listed. Its screens and its nested page are hidden.
  await expect(pageRow(page, "Booking, 3 screens")).toBeVisible();
  await expect(pageRow(page, "Choose a space")).toHaveCount(0);
  await expect(pageRow(page, "Reserve a desk")).toHaveCount(0);
  await expect(pageRow(page, "Mobile, 1 screen")).toHaveCount(0);
  await expect(pageRow(page, "A start")).toHaveCount(0);
  // Selection, focus, and the canvas view do not change.
  await expect(pageRow(page, "Library, 1 screen")).toHaveAttribute("aria-current", "page");
  await expect(screenFigure(page, "Foundations")).toHaveAttribute("aria-current", "true");
  expect(await placements(page)).toEqual(view);
  expect(await canvasTransform(page)).toBe(transform);
  // Hidden rows take no space: the next page row follows the Booking row directly.
  const bookingBox = await pageRow(page, "Booking, 3 screens").boundingBox();
  const nextBox = await pageRow(page, "Booking flow, 1 screen").boundingBox();
  expect(nextBox!.y - (bookingBox!.y + bookingBox!.height)).toBeLessThan(4);

  // The Uncategorized list also collapses, from the keyboard.
  await pageRow(page, "Screens in Uncategorized").focus();
  await page.keyboard.press("Enter");
  await expect(pageRow(page, "Screens in Uncategorized")).toHaveAttribute("aria-expanded", "false");
  await expect(pageRow(page, "About")).toHaveCount(0);

  await page.reload();
  await expect(bookingList).toHaveAttribute("aria-expanded", "false");
  await expect(pageRow(page, "Screens in Uncategorized")).toHaveAttribute("aria-expanded", "false");
  await expect(pageRow(page, "Choose a space")).toHaveCount(0);
  await expect(pageRow(page, "Mobile, 1 screen")).toHaveCount(0);

  // Tab moves from the collapsed Booking page to the next page's arrow, past the hidden rows.
  await pageRow(page, "Booking, 3 screens").focus();
  await page.keyboard.press("Tab");
  await expect(pageRow(page, "Screens in Booking flow")).toBeFocused();

  await bookingList.focus();
  await page.keyboard.press("Space");
  await expect(bookingList).toHaveAttribute("aria-expanded", "true");
  await expect(pageRow(page, "Choose a space")).toBeVisible();
  // The nested page comes back with its own choice.
  await expect(pageRow(page, "Screens in Mobile")).toHaveAttribute("aria-expanded", "true");
  await expect(pageRow(page, "A start")).toBeVisible();
  await page.reload();
  await expect(bookingList).toHaveAttribute("aria-expanded", "true");
  await expect(pageRow(page, "Reserve a desk")).toBeVisible();
});

test("Alt-click and the header control collapse and expand nested pages too, and the choices last after a reload", async ({ page }) => {
  const collapseAll = page.getByRole("button", { name: "Collapse all pages", exact: true });
  const expandAll = page.getByRole("button", { name: "Expand all pages", exact: true });

  // Alt-click on an expanded page collapses the page and every nested page.
  await pageRow(page, "Screens in Booking").click({ modifiers: ["Alt"] });
  await expect(pageRow(page, "Screens in Booking")).toHaveAttribute("aria-expanded", "false");
  await expect(pageRow(page, "Mobile, 1 screen")).toHaveCount(0);
  await pageRow(page, "Screens in Booking").click();
  await expect(pageRow(page, "Screens in Mobile")).toHaveAttribute("aria-expanded", "false");
  await expect(pageRow(page, "A start")).toHaveCount(0);
  // Alt-click on a collapsed page expands them all again.
  await pageRow(page, "Screens in Booking").click();
  await pageRow(page, "Screens in Booking").click({ modifiers: ["Alt"] });
  await expect(pageRow(page, "Screens in Mobile")).toHaveAttribute("aria-expanded", "true");
  await expect(pageRow(page, "A start")).toBeVisible();
  // Other pages keep their choices.
  await expect(pageRow(page, "Screens in Booking flow")).toHaveAttribute("aria-expanded", "true");

  await collapseAll.click();
  // Only top-level page rows stay listed, and the selection does not change.
  await expect(pagesNavigation(page)).toMatchAriaSnapshot(`
    - navigation "Folder pages":
      - button "Screens in Booking"
      - button "Booking, 3 screens"
      - button "Screens in Booking flow"
      - button "Booking flow, 1 screen"
      - button "Screens in Confirmation"
      - button "Confirmation, 1 screen"
      - button "Drafts, 0 screens"
      - button "Screens in Library"
      - button "Library, 1 screen"
      - button "Screens in Uncategorized"
      - button "Uncategorized, 2 screens"
  `);
  await expect(pageRow(page, "Booking, 3 screens")).toHaveAttribute("aria-current", "page");
  await expect(expandAll).toBeVisible();
  await page.reload();
  await expect(pageRow(page, "Screens in Library")).toHaveAttribute("aria-expanded", "false");
  await expandAll.click();
  await expect(collapseAll).toBeVisible();
  await expect(pageRow(page, "A start")).toBeVisible();
  await expect(pageRow(page, "Foundations")).toBeVisible();

  // The control is hidden with the page list when the panel is closed.
  await page.getByRole("button", { name: "Collapse pages panel" }).click();
  await expect(collapseAll).toBeHidden();
});

test.describe("a page with only nested pages", () => {
  test.use({
    files: {
      "screens/app/home.html": screenHtml({ title: "Home", meta: [widthTag("390"), heightTag("844")] }),
      "screens/tutor/chat/thread.html": screenHtml({ title: "Thread", meta: [widthTag("390"), heightTag("844")] }),
      "screens/tutor/library/shelf.html": screenHtml({ title: "Shelf", meta: [widthTag("390"), heightTag("844")] }),
    },
    emptyFolders: [],
  });

  test("has an arrow that collapses its whole subtree, and keeps the choice after a reload", async ({ page }) => {
    const tutorList = pageRow(page, "Screens in Tutor");
    await expect(tutorList).toHaveAttribute("aria-expanded", "true");
    await expect(pageRow(page, "Thread")).toBeVisible();

    await tutorList.click();
    await expect(tutorList).toHaveAttribute("aria-expanded", "false");
    await expect(pagesNavigation(page)).toMatchAriaSnapshot(`
      - navigation "Folder pages":
        - button "Screens in App" [expanded]
        - button "App, 1 screen"
        - button "Home"
        - button "Screens in Tutor"
        - button "Tutor, 2 screens"
    `);
    await page.reload();
    await expect(tutorList).toHaveAttribute("aria-expanded", "false");
    await expect(pageRow(page, "Chat, 1 screen")).toHaveCount(0);

    // Selecting the page expands it again.
    await pageRow(page, "Tutor, 2 screens").click();
    await expect(tutorList).toHaveAttribute("aria-expanded", "true");
    await expect(pageRow(page, "Shelf")).toBeVisible();
  });
});

test("selecting a collapsed page expands its screen list and keeps it expanded after a reload", async ({ page }) => {
  await pageRow(page, "Screens in Library").click();
  await expect(pageRow(page, "Foundations")).toHaveCount(0);
  await expect(pageRow(page, "Booking, 3 screens")).toHaveAttribute("aria-current", "page");

  await pageRow(page, "Library, 1 screen").click();
  await expect(pageRow(page, "Library, 1 screen")).toHaveAttribute("aria-current", "page");
  await expect(pageRow(page, "Screens in Library")).toHaveAttribute("aria-expanded", "true");
  await expect(pageRow(page, "Foundations")).toBeVisible();
  // Selecting the shown page again does not collapse it.
  await pageRow(page, "Library, 1 screen").click();
  await expect(pageRow(page, "Screens in Library")).toHaveAttribute("aria-expanded", "true");

  await page.reload();
  await expect(pageRow(page, "Screens in Library")).toHaveAttribute("aria-expanded", "true");
});

test("searches pages and screens by name, and clearing the search shows the tree as before", async ({ page }) => {
  const search = page.getByRole("searchbox", { name: "Search pages and screens" });
  await pageRow(page, "Screens in Library").click();
  await expect(pageRow(page, "Foundations")).toHaveCount(0);

  // / focuses the field from anywhere outside a text control.
  await page.keyboard.press("/");
  await expect(search).toBeFocused();
  await page.keyboard.type("FOUND");
  // A matching screen shows with its page row, although that page is collapsed. Search rows have no arrows.
  await expect(pagesNavigation(page)).toMatchAriaSnapshot(`
    - navigation "Folder pages":
      - button "Library, 1 screen"
      - button "Foundations"
  `);
  await expect(pagesNavigation(page).getByRole("button")).toHaveCount(2);
  await expect(page.getByRole("button", { name: "Collapse all pages" })).toHaveCount(0);

  // Results keep their actions: a page row selects the page, and a screen row focuses the screen.
  await pageRow(page, "Library, 1 screen").click();
  await expect(pageRow(page, "Library, 1 screen")).toHaveAttribute("aria-current", "page");
  await pageRow(page, "Foundations").click();
  await expect(screenFigure(page, "Foundations")).toHaveAttribute("aria-current", "true");

  // A page that matches by name shows all its own screens, under the rows of its ancestors.
  await search.fill("mobile");
  await expect(pagesNavigation(page)).toMatchAriaSnapshot(`
    - navigation "Folder pages":
      - button "Booking, 3 screens"
      - button "Mobile, 1 screen"
      - button "A start"
  `);
  await search.fill("no such name");
  await expect(pagesNavigation(page).getByRole("button")).toHaveCount(0);
  await expect(pagesNavigation(page).getByRole("status")).toHaveText("No pages or screens match.");

  // Escape clears the field, and the collapsed screen lists are as before the search.
  await search.press("Escape");
  await expect(search).toHaveValue("");
  await expect(search).toBeFocused();
  await expect(pageRow(page, "Screens in Library")).toHaveAttribute("aria-expanded", "false");
  await expect(pageRow(page, "Foundations")).toHaveCount(0);
  await expect(pageRow(page, "Screens in Booking")).toHaveAttribute("aria-expanded", "true");
  await expect(pagesNavigation(page).getByRole("button")).toHaveCount(20);
  // Escape in the empty field leaves it, and keeps the focused screen. The next Escape clears that.
  await search.press("Escape");
  await expect(search).not.toBeFocused();
  await expect(screenFigure(page, "Foundations")).toHaveAttribute("aria-current", "true");
  await page.keyboard.press("Escape");
  await expect(page.locator('figure[aria-current="true"]')).toHaveCount(0);
  await page.reload();
  await expect(pageRow(page, "Screens in Library")).toHaveAttribute("aria-expanded", "false");
});

test("/ opens a collapsed Pages panel to focus its search field", async ({ page }) => {
  await page.getByRole("button", { name: "Collapse pages panel" }).click();
  await page.keyboard.press("/");
  await expect(page.getByRole("button", { name: "Collapse pages panel" })).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByRole("searchbox", { name: "Search pages and screens" })).toBeFocused();
  await expect(page.getByRole("searchbox", { name: "Search pages and screens" })).toHaveValue("");
});

test("keeps screen lists usable for the visit when browser storage is blocked", async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, "localStorage", { get: () => { throw new DOMException("Blocked", "SecurityError"); } });
  });
  await page.reload();
  await expect(pageRow(page, "Screens in Booking")).toHaveAttribute("aria-expanded", "true");
  await pageRow(page, "Screens in Booking").click();
  await expect(pageRow(page, "Screens in Booking")).toHaveAttribute("aria-expanded", "false");
  await expect(pageRow(page, "Choose a space")).toHaveCount(0);
  await pageRow(page, "Library, 1 screen").click();
  await expect(pageRow(page, "Library, 1 screen")).toHaveAttribute("aria-current", "page");
});

test("opens on the first page and places its screens in one row, grouped by folder, from path order and frame bounds", async ({ page }) => {
  await expect(pageRow(page, "Booking, 3 screens")).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("main", { name: "Canvas" })).toMatchAriaSnapshot(`
    - main "Canvas":
      - region "Booking":
        - figure "Choose a space"
        - figure "Reserve a desk"
      - region "Booking / Mobile":
        - figure "A start"
  `);
  await expect(page.getByRole("region")).toHaveCount(2);

  // Screens start at (40, 70) and are separated by 90 canvas pixels, within and between folders.
  await expect.poll(() => placements(page)).toEqual([
    { name: "Choose a space", x: 40, y: 70, width: 360 },
    { name: "Reserve a desk", x: 490, y: 70, width: 400 },
    { name: "A start", x: 980, y: 70, width: 390 },
  ]);
  // Without an aggregate view, page groups have no labels on the canvas.
  await expect(page.getByRole("main", { name: "Canvas" }).getByText("Booking / Mobile")).toHaveCount(0);
});

test("filters a page with its descendants and shows root-level screens as Uncategorized", async ({ page }) => {
  await pageRow(page, "Library, 1 screen").click();
  await expect(pageRow(page, "Library, 1 screen")).toHaveAttribute("aria-current", "page");
  await expect(pageRow(page, "Booking, 3 screens")).not.toHaveAttribute("aria-current");
  // Placement is derived again for the shown screens.
  await expect.poll(() => placements(page)).toEqual([{ name: "Foundations", x: 40, y: 70, width: 860 }]);

  // A page shows its descendants, but not a sibling folder whose name starts the same.
  await pageRow(page, "Booking, 3 screens").click();
  await expect.poll(() => placements(page)).toEqual([
    { name: "Choose a space", x: 40, y: 70, width: 360 },
    { name: "Reserve a desk", x: 490, y: 70, width: 400 },
    { name: "A start", x: 980, y: 70, width: 390 },
  ]);

  // Uncategorized holds only the root-level screens, not every descendant of the screens folder.
  await pageRow(page, "Uncategorized, 2 screens").click();
  await expect.poll(() => placements(page)).toEqual([
    { name: "About", x: 40, y: 70, width: 600 },
    { name: "Standalone notes", x: 730, y: 70, width: 1200 },
  ]);

  await pageRow(page, "Drafts, 0 screens").click();
  await expect(page.getByRole("figure")).toHaveCount(0);
  await expect(page.getByRole("status")).toHaveText("No screens on this page.Add an HTML file to this folder to see it here.");
});

test("focuses a screen from navigation and switches to its page when it is filtered out", async ({ page }) => {
  const foundations = screenFigure(page, "Foundations");

  await pageRow(page, "Library, 1 screen").click();
  await pageRow(page, "Foundations").click();
  await expect(foundations).toHaveAttribute("aria-current", "true");
  await expect(foundations).toBeInViewport({ ratio: 0.99 });
  await expect(pageRow(page, "Foundations")).toHaveAttribute("aria-current", "true");
  // Focus does not change the chosen page when the screen is on it.
  await expect(pageRow(page, "Library, 1 screen")).toHaveAttribute("aria-current", "page");

  await pageRow(page, "Booking, 3 screens").click();
  await pageRow(page, "Standalone notes").click();
  await expect(pageRow(page, "Uncategorized, 2 screens")).toHaveAttribute("aria-current", "page");
  await expect(screenFigure(page, "Standalone notes")).toHaveAttribute("aria-current", "true");
  await expect(screenFigure(page, "Standalone notes")).toBeInViewport({ ratio: 0.99 });
  await expect(screenFigure(page, "About")).not.toHaveAttribute("aria-current");

  // Choosing a page clears the focused screen.
  await pageRow(page, "Booking, 3 screens").click();
  await expect(page.locator('figure[aria-current="true"]')).toHaveCount(0);
});

test("shares the shown page and focused screen through the URL, with Back, Forward, and edited links", async ({ page, context }) => {
  // Studio names the first page in the URL as soon as it opens.
  await expect(page).toHaveURL(/#page=booking$/);
  await pageRow(page, "Library, 1 screen").click();
  await expect(page).toHaveURL(/#page=library$/);
  await pageRow(page, "Foundations").click();
  await expect(page).toHaveURL(/#page=library&screen=screens\/library\/foundations\.html$/);

  // A coworker who opens the link sees the same page and screen.
  const shared = await context.newPage();
  await shared.goto(page.url());
  await expect(pageRow(shared, "Library, 1 screen")).toHaveAttribute("aria-current", "page");
  await expect(screenFigure(shared, "Foundations")).toHaveAttribute("aria-current", "true");
  await expect(screenFigure(shared, "Foundations")).toBeInViewport({ ratio: 0.99 });
  await shared.close();

  // Page and screen choices, and a cleared focus, are history entries.
  await page.goBack();
  await expect(page).toHaveURL(/#page=library$/);
  await expect(page.locator('figure[aria-current="true"]')).toHaveCount(0);
  await page.goBack();
  await expect(pageRow(page, "Booking, 3 screens")).toHaveAttribute("aria-current", "page");
  await page.goForward();
  await page.goForward();
  await expect(screenFigure(page, "Foundations")).toHaveAttribute("aria-current", "true");
  await page.keyboard.press("Escape");
  await expect(page).toHaveURL(/#page=library$/);
  await expect(page.locator('figure[aria-current="true"]')).toHaveCount(0);
  // Back after Escape focuses the screen again, so no Back step is lost.
  await page.goBack();
  await expect(page).toHaveURL(/#page=library&screen=screens\/library\/foundations\.html$/);
  await expect(screenFigure(page, "Foundations")).toHaveAttribute("aria-current", "true");

  // An edited link shows what it names. A link that names nothing known shows the first page.
  await page.evaluate(() => (window.location.hash = "#page=&screen=screens/about.html"));
  await expect(pageRow(page, "Uncategorized, 2 screens")).toHaveAttribute("aria-current", "page");
  await expect(screenFigure(page, "About")).toHaveAttribute("aria-current", "true");
  await page.evaluate(() => (window.location.hash = "#page=missing&screen=%E0%A4%A"));
  await expect(pageRow(page, "Booking, 3 screens")).toHaveAttribute("aria-current", "page");
  await expect(page).toHaveURL(/#page=booking$/);
});
