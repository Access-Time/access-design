import { chmod, mkdir, readFile, rename, rm, symlink, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { expect, test as base, type Locator, type Page, type Request } from "@playwright/test";
import { createDesignFolder, snapshotTree, type DesignFiles, type DisposableDesignFolder } from "./support/designFolder.js";
import { heightTag, screenDiagnostics, screenElement, screenFigure, screenHtml, widthTag } from "./support/screenSources.js";
import { startCli, startStudio, type RunningStudio } from "./support/studioProcess.js";

/**
 * Live updates: the author changes files in the design folder while Studio
 * is open. Every test edits a disposable folder through ordinary file calls,
 * as an editor or an agent would.
 */
interface LiveDesign {
  folder: DisposableDesignFolder;
  studio: RunningStudio;
  write(relativePath: string, contents: string | Buffer): Promise<void>;
  remove(relativePath: string): Promise<void>;
  move(from: string, to: string): Promise<void>;
  chmod(relativePath: string, mode: number): Promise<void>;
}

type OpenLiveDesign = (files: DesignFiles, emptyFolders?: string[]) => Promise<LiveDesign>;

const test = base.extend<{ openDesign: OpenLiveDesign }>({
  openDesign: async ({ page }, use) => {
    const cleanups: (() => Promise<unknown>)[] = [];
    try {
      await use(async (files, emptyFolders) => {
        const folder = await createDesignFolder(files, emptyFolders);
        cleanups.push(() => folder.dispose());
        const studio = await startStudio(folder.designDir);
        cleanups.push(() => studio.stop());
        await page.goto(studio.url);
        const inFolder = (relativePath: string): string => path.join(folder.designDir, relativePath);
        return {
          folder,
          studio,
          write: async (relativePath, contents) => {
            await mkdir(path.dirname(inFolder(relativePath)), { recursive: true });
            await writeFile(inFolder(relativePath), contents);
          },
          remove: (relativePath) => rm(inFolder(relativePath), { recursive: true }),
          move: async (from, to) => {
            await mkdir(path.dirname(inFolder(to)), { recursive: true });
            await rename(inFolder(from), inFolder(to));
          },
          chmod: (relativePath, mode) => chmod(inFolder(relativePath), mode),
        };
      });
    } finally {
      for (const cleanup of cleanups.reverse()) await cleanup();
    }
  },
});

const require = createRequire(import.meta.url);

/** Pacifico (SIL OFL 1.1). The Latin file has Latin glyphs; the Cyrillic file has none. */
const pacifico = (subset: "latin" | "cyrillic"): Promise<Buffer> =>
  readFile(require.resolve(`@fontsource/pacifico/files/pacifico-${subset}-400-normal.woff2`));

const squareSvg = (size: number): string =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}"><rect width="${size}" height="${size}" fill="teal"/></svg>`;

/**
 * Marks the rendered element of each named screen. A screen that renders again
 * gets a new element without the mark, so the mark shows which screens stayed.
 */
async function markScreens(page: Page, names: string[]): Promise<void> {
  for (const name of names) {
    await screenElement(page, name).evaluate((element) => element.setAttribute("data-test-mark", ""));
  }
}

const isMarked = (page: Page, name: string): Promise<boolean> =>
  screenElement(page, name).evaluate((element) => element.hasAttribute("data-test-mark"));

const mobileScreen = (title: string, body = `<h1>${title}</h1>`): string =>
  screenHtml({ title, meta: [widthTag("360"), heightTag("700")], body });

const navigation = (page: Page): Locator => page.getByRole("navigation", { name: "Folder pages" });
const pageRows = (page: Page): Promise<(string | null)[]> =>
  navigation(page)
    .locator("button.folder-row")
    .evaluateAll((rows) => rows.map((row) => row.getAttribute("aria-label")));
const screenRows = (page: Page): Locator => navigation(page).locator("button.screen-row");
const zoomLabel = (page: Page): Locator =>
  page.getByRole("toolbar", { name: "Canvas zoom controls" }).locator(".zoom-label");

const navigationButton = (page: Page, name: string): Locator => navigation(page).getByRole("button", { name, exact: true });

const viewTransform = (page: Page): Promise<string> =>
  page.locator(".canvas-world").evaluate((world: HTMLElement) => world.style.transform);

/**
 * Counts the requests that the page has started and that have not ended.
 * The change stream stays open, so it is not counted.
 */
function countOpenRequests(page: Page): () => number {
  const open = new Set<Request>();
  page.on("request", (request) => {
    if (!request.url().endsWith("/api/events")) open.add(request);
  });
  page.on("requestfinished", (request) => open.delete(request));
  page.on("requestfailed", (request) => open.delete(request));
  return () => open.size;
}

/** Pans with the wheel. Unlike a press on the canvas, the wheel keeps the focused screen. */
async function panBy(page: Page, dx: number, dy: number): Promise<void> {
  const before = await viewTransform(page);
  await page.mouse.move(1100, 400);
  await page.mouse.wheel(-dx, -dy);
  await expect.poll(() => viewTransform(page)).not.toBe(before);
}

async function figureBox(page: Page, name: string): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await screenFigure(page, name).boundingBox();
  if (!box) throw new Error(`${name} is not shown.`);
  return box;
}

test("shows added, moved, and removed screens and folders without a reload", async ({ page, openDesign }) => {
  // One parent page holds every folder, so Studio shows all of them on the page it opens.
  const design = await openDesign({ "screens/project/booking/choose.html": mobileScreen("Choose a space") });
  await expect(screenFigure(page, "Choose a space")).toBeVisible();
  const zoom = await zoomLabel(page).textContent();
  const chooseBox = await figureBox(page, "Choose a space");

  await design.write("screens/project/booking/reserve.html", mobileScreen("Reserve a desk"));
  await design.write("screens/project/library/foundations.html", mobileScreen("Foundations"));

  await expect.poll(() => pageRows(page)).toEqual(["Project, 3 screens", "Booking, 2 screens", "Library, 1 screen"]);
  await expect(screenRows(page)).toHaveText(["Choose a space", "Reserve a desk", "Foundations"]);
  await expect(screenFigure(page, "Reserve a desk")).toBeVisible();
  await expect(screenFigure(page, "Foundations")).toBeVisible();

  await design.move("screens/project/booking/reserve.html", "screens/project/confirmation/reserve.html");
  await design.remove("screens/project/library");

  await expect.poll(() => pageRows(page)).toEqual([
    "Project, 2 screens",
    "Booking, 1 screen",
    "Confirmation, 1 screen",
  ]);
  await expect(screenRows(page)).toHaveText(["Choose a space", "Reserve a desk"]);
  await expect(screenFigure(page, "Foundations")).toHaveCount(0);
  await expect(page.locator("[data-ad-screen]")).toHaveCount(2);
  await expect(page.getByRole("region", { name: "Project / Confirmation" }).getByRole("figure", { name: "Reserve a desk" })).toBeVisible();

  // A renamed page folder takes its screens with it.
  await design.move("screens/project/confirmation", "screens/project/booking/done");

  await expect.poll(() => pageRows(page)).toEqual(["Project, 2 screens", "Booking, 2 screens", "Done, 1 screen"]);
  await expect(page.getByRole("region", { name: "Project / Booking / Done" }).getByRole("figure", { name: "Reserve a desk" })).toBeVisible();
  await expect(page.locator("[data-ad-screen]")).toHaveCount(2);

  // Live updates never move the view.
  await expect(zoomLabel(page)).toHaveText(zoom ?? "");
  expect(await figureBox(page, "Choose a space")).toEqual(chooseBox);
});

test("keeps collapsed screen lists through added and removed pages, and new pages start expanded", async ({ page, openDesign }) => {
  const live = await openDesign({
    "screens/booking/choose.html": mobileScreen("Choose"),
    "screens/library/foundations.html": mobileScreen("Foundations"),
  });
  const navigation = page.getByRole("navigation", { name: "Folder pages" });
  const button = (name: string) => navigation.getByRole("button", { name, exact: true });
  await button("Screens in Booking").click();
  await expect(button("Choose")).toHaveCount(0);

  await live.write("screens/checkout/pay.html", mobileScreen("Pay"));
  await expect(button("Screens in Checkout")).toHaveAttribute("aria-expanded", "true");
  await expect(button("Pay")).toBeVisible();
  await live.remove("screens/library");
  await expect(button("Library, 1 screen")).toHaveCount(0);
  await live.write("screens/booking/confirm.html", mobileScreen("Confirm"));
  await expect(button("Booking, 2 screens")).toBeVisible();
  await expect(button("Screens in Booking")).toHaveAttribute("aria-expanded", "false");
  await expect(button("Confirm")).toHaveCount(0);
});

test("keeps the last valid version while a screen cannot be read, then recovers", async ({ page, openDesign }) => {
  const design = await openDesign({ "screens/saved.html": mobileScreen("Saved", "<h1>Saved content</h1>") });
  const screen = screenElement(page, "Saved");
  await expect(screen.getByRole("heading", { name: "Saved content" })).toBeVisible();

  // A file that exists but cannot be read, as during some saves or permission changes.
  await design.chmod("screens/saved.html", 0o000);

  await expect(screenDiagnostics(page, "Saved")).toHaveText([
    "Could not load screens/saved.html.",
    "Showing the last valid version of this screen.",
  ]);
  await expect(screen.getByRole("heading", { name: "Saved content" })).toBeVisible();

  await design.chmod("screens/saved.html", 0o644);
  await design.write("screens/saved.html", mobileScreen("Saved", "<h1>Updated content</h1>"));

  await expect(screen.getByRole("heading", { name: "Updated content" })).toBeVisible();
  await expect(screenDiagnostics(page, "Saved")).toHaveCount(0);
});

test("updates an edited screen and its name, and leaves other screens mounted", async ({ page, openDesign }) => {
  const linked = (title: string, body: string): string =>
    mobileScreen(title, body).replace("</head>", '<link rel="stylesheet" href="../own.css"></head>');
  const design = await openDesign({
    "screens/edited.html": linked("First title", '<h1 class="tone">First body</h1>'),
    "screens/other.html": mobileScreen("Other", "<h1>Other body</h1>"),
    "own.css": ".tone { color: rgb(0, 0, 255); }",
  });
  await expect(screenElement(page, "Other").getByRole("heading")).toBeVisible();
  await expect(screenElement(page, "First title").getByRole("heading")).toBeVisible();
  await markScreens(page, ["Other"]);

  await design.write("screens/edited.html", linked("Second title", '<h1 class="tone">Second body</h1>'));

  await expect(screenElement(page, "Second title").getByRole("heading", { name: "Second body" })).toBeVisible();
  await expect(screenRows(page)).toHaveText(["Second title", "Other"]);

  await design.write("own.css", ".tone { color: rgb(255, 0, 0); }");

  await expect(screenElement(page, "Second title").getByRole("heading")).toHaveCSS("color", "rgb(255, 0, 0)");
  expect(await isMarked(page, "Other")).toBe(true);
});

test("shows created and edited images and fonts", async ({ page, openDesign }) => {
  const design = await openDesign({
    "screens/assets.html": screenHtml({
      title: "Assets",
      meta: [widthTag("600"), heightTag("400")],
      css: `@font-face { font-family: "Live Script"; src: url("../fonts/script.woff2") format("woff2"); }
        .probe { font: 32px "Live Script", monospace; white-space: nowrap; }`,
      body: '<img src="../images/mark.svg" alt="Mark"><span class="probe">Hamburgefonstiv</span>',
    }),
    "images/mark.svg": squareSvg(20),
  });
  const screen = screenElement(page, "Assets");
  const image = screen.getByRole("img", { name: "Mark" });
  const probe = screen.locator(".probe");
  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(20);
  // Without the font file, the fallback font applies.
  const fallbackWidth = await probe.evaluate((element) => element.getBoundingClientRect().width);

  await design.write("images/mark.svg", squareSvg(40));
  await design.write("fonts/script.woff2", await pacifico("latin"));

  await expect.poll(() => image.evaluate((element: HTMLImageElement) => element.naturalWidth)).toBe(40);
  await expect
    .poll(() => probe.evaluate((element) => element.getBoundingClientRect().width))
    .not.toBeCloseTo(fallbackWidth, 0);

  // A font file without Latin glyphs leaves the text in the fallback font again.
  await design.write("fonts/script.woff2", await pacifico("cyrillic"));

  await expect.poll(() => probe.evaluate((element) => element.getBoundingClientRect().width)).toBeCloseTo(fallbackWidth, 0);
});

test("moves neighbouring screens when a resource changes a screen size, without moving the view", async ({
  page,
  openDesign,
}) => {
  const design = await openDesign({
    // One parent page shows both folders.
    "screens/row/a/sized.html": screenHtml({ title: "Sized" }).replace(
      "</head>",
      '<link rel="stylesheet" href="../../../shared/size.css"></head>',
    ),
    "screens/row/b/next.html": mobileScreen("Next"),
    "shared/size.css": "body { width: 400px; height: 300px; }",
  });
  await expect(screenFigure(page, "Next")).toBeVisible();
  await expect(screenFigure(page, "Sized").locator("figcaption")).toHaveText("Sized400 × 300");
  const zoom = await zoomLabel(page).textContent();
  const scale = (await screenElement(page, "Next").evaluate((element) => element.getBoundingClientRect().width)) / 360;
  const sizedBox = await figureBox(page, "Sized");
  const nextBox = await figureBox(page, "Next");

  await design.write("shared/size.css", "body { width: 600px; height: 300px; }");

  await expect(screenFigure(page, "Sized").locator("figcaption")).toHaveText("Sized600 × 300");
  await expect.poll(async () => (await figureBox(page, "Next")).x).toBeCloseTo(nextBox.x + 200 * scale, 1);
  expect((await figureBox(page, "Sized")).x).toBeCloseTo(sizedBox.x, 3);
  await expect(zoomLabel(page)).toHaveText(zoom ?? "");
});

test("keeps the view and a surviving focus, clears a removed focus, and leaves a removed page", async ({
  page,
  openDesign,
}) => {
  const design = await openDesign({
    "screens/booking/choose.html": mobileScreen("Choose a space"),
    "screens/booking/reserve.html": mobileScreen("Reserve a desk"),
    "screens/library/foundations.html": screenHtml({ title: "Foundations", meta: [widthTag("860"), heightTag("760")] }),
  });
  // Studio opens on the first page.
  await expect(navigationButton(page, "Booking, 2 screens")).toHaveAttribute("aria-current", "page");
  await expect(page.locator("[data-ad-screen]")).toHaveCount(2);
  await navigationButton(page, "Reserve a desk").click();
  await expect(screenFigure(page, "Reserve a desk")).toHaveAttribute("aria-current", "true");
  await expect(page).toHaveURL(/#page=booking&screen=screens\/booking\/reserve\.html$/);
  await panBy(page, -30, 20);
  const view = await viewTransform(page);

  // An edit keeps the focused screen and the view.
  await design.write("screens/booking/reserve.html", mobileScreen("Reserve a desk", "<h1>Edited</h1>"));
  await expect(screenElement(page, "Reserve a desk").getByRole("heading", { name: "Edited" })).toBeVisible();
  // Removing another screen moves the focused screen to the first place, but not the view.
  await design.remove("screens/booking/choose.html");
  await expect(screenFigure(page, "Choose a space")).toHaveCount(0);
  await expect(screenFigure(page, "Reserve a desk")).toHaveAttribute("aria-current", "true");
  await expect(navigationButton(page, "Reserve a desk")).toHaveAttribute("aria-current", "true");
  expect(await viewTransform(page)).toBe(view);

  // A removed focused screen loses focus. The view stays, and the chosen page stays while its folder exists.
  await design.remove("screens/booking/reserve.html");
  await expect(page.getByRole("status")).toContainText("No screens on this page.");
  await expect(navigationButton(page, "Booking, 0 screens")).toHaveAttribute("aria-current", "page");
  await expect(page).toHaveURL(/#page=booking$/);
  expect(await viewTransform(page)).toBe(view);
  // The focus does not come back with a screen at the same path.
  await design.write("screens/booking/reserve.html", mobileScreen("Reserve a desk"));
  await expect(screenFigure(page, "Reserve a desk")).toBeVisible();
  await expect(screenFigure(page, "Reserve a desk")).not.toHaveAttribute("aria-current", "true");
  await expect(navigation(page).locator('[aria-current="true"]')).toHaveCount(0);
  expect(await viewTransform(page)).toBe(view);

  // A removed chosen page selects the first remaining page and fits.
  await design.remove("screens/booking");
  await expect(navigationButton(page, "Library, 1 screen")).toHaveAttribute("aria-current", "page");
  await expect(page).toHaveURL(/#page=library$/);
  await expect(page.locator("[data-ad-screen]")).toHaveCount(1);
  await expect(screenFigure(page, "Foundations")).toBeVisible();
  await expect.poll(() => viewTransform(page)).not.toBe(view);
  const fitted = await viewTransform(page);
  await page.getByRole("toolbar", { name: "Canvas zoom controls" }).getByRole("button", { name: "Fit", exact: true }).click();
  expect(await viewTransform(page)).toBe(fitted);
});

test("never changes the design folder while it follows changes", async ({ page, openDesign }) => {
  const design = await openDesign({
    "screens/booking/choose.html": mobileScreen("Choose a space").replace(
      "</head>",
      '<link rel="stylesheet" href="../../shared/theme.css"></head>',
    ),
    "shared/theme.css": "h1 { color: rgb(0, 0, 255); }",
    "images/mark.svg": squareSvg(20),
  });
  await expect(screenFigure(page, "Choose a space")).toBeVisible();

  await design.write("screens/booking/reserve.html", mobileScreen("Reserve a desk"));
  await design.write("shared/theme.css", "h1 { color: rgb(255, 0, 0); }");
  await design.move("screens/booking/choose.html", "screens/library/choose.html");
  await design.write("screens/drafts/empty.html", "");
  await expect(screenRows(page)).toHaveText(["Reserve a desk", "Empty", "Choose a space"]);
  const written = await snapshotTree(design.folder.designDir);
  const openRequests = countOpenRequests(page);

  await panBy(page, 80, 40);
  await navigationButton(page, "Library, 1 screen").click();
  await navigationButton(page, "Choose a space").click();
  // Studio shows both choices, and the local process has answered every request they caused.
  await expect(navigationButton(page, "Library, 1 screen")).toHaveAttribute("aria-current", "page");
  await expect(screenFigure(page, "Choose a space")).toHaveAttribute("aria-current", "true");
  await expect(screenElement(page, "Choose a space").getByRole("heading")).toHaveCSS("color", "rgb(255, 0, 0)");
  await expect.poll(openRequests).toBe(0);

  expect(await snapshotTree(design.folder.designDir)).toEqual(written);
});

test("keeps the last valid version while a screen source is empty, as in the middle of a save", async ({
  page,
  openDesign,
}) => {
  const design = await openDesign({ "screens/saved.html": mobileScreen("Saved", "<h1>Saved content</h1>") });
  const screen = screenElement(page, "Saved");
  await expect(screen.getByRole("heading", { name: "Saved content" })).toBeVisible();

  await design.write("screens/saved.html", "");

  await expect(screenDiagnostics(page, "Saved")).toHaveText([
    "screens/saved.html is empty. It may still be being written.",
    "Showing the last valid version of this screen.",
  ]);
  await expect(screen.getByRole("heading", { name: "Saved content" })).toBeVisible();
  await expect(screenRows(page)).toHaveText(["Saved"]);

  await design.write("screens/saved.html", mobileScreen("Saved", "<h1>Complete content</h1>"));

  await expect(screen.getByRole("heading", { name: "Complete content" })).toBeVisible();
  await expect(screenDiagnostics(page, "Saved")).toHaveCount(0);
});

test("keeps the last valid version while a stylesheet cannot be read, and drops a removed stylesheet", async ({
  page,
  openDesign,
}) => {
  const design = await openDesign({
    "screens/styled.html": mobileScreen("Styled", '<h1 class="tone">Styled</h1>').replace(
      "</head>",
      '<link rel="stylesheet" href="../theme.css"></head>',
    ),
    "theme.css": ".tone { color: rgb(0, 0, 255); }",
  });
  const heading = screenElement(page, "Styled").getByRole("heading");
  await expect(heading).toHaveCSS("color", "rgb(0, 0, 255)");

  await design.chmod("theme.css", 0o000);

  await expect(screenDiagnostics(page, "Styled")).toHaveText([
    "Could not load theme.css.",
    "Showing the last valid version of this screen.",
  ]);
  await expect(heading).toHaveCSS("color", "rgb(0, 0, 255)");

  await design.chmod("theme.css", 0o644);
  await design.write("theme.css", ".tone { color: rgb(255, 0, 0); }");

  await expect(heading).toHaveCSS("color", "rgb(255, 0, 0)");
  await expect(screenDiagnostics(page, "Styled")).toHaveCount(0);

  // A stylesheet that no longer exists is skipped, as a browser skips it.
  await design.remove("theme.css");

  await expect(heading).toHaveCSS("color", "rgb(0, 0, 0)");
  await expect(screenDiagnostics(page, "Styled")).toHaveCount(0);
});

test("keeps pages and screens while a folder cannot be read, then recovers", async ({ page, openDesign }) => {
  const design = await openDesign({
    "screens/booking/choose.html": mobileScreen("Choose a space"),
    "screens/library/foundations.html": mobileScreen("Foundations"),
  });
  // Screen names must load before the folder becomes unreadable.
  await expect(screenRows(page)).toHaveText(["Choose a space", "Foundations"]);
  // Studio shows the first page, Booking.
  await expect(page.locator("[data-ad-screen]")).toHaveCount(1);

  await design.chmod("screens/booking", 0o000);
  // A later change makes the local process read the folder again while part of it is unreadable.
  await design.write("screens/library/colors.html", mobileScreen("Colors"));
  await expect.poll(() => design.studio.output()).toContain("access-design: could not read the design folder");

  await expect(screenRows(page)).toHaveText(["Choose a space", "Foundations"]);
  await expect(screenElement(page, "Choose a space").getByRole("heading")).toBeVisible();

  // An edit to a screen in a folder that can be read still shows.
  await navigationButton(page, "Library, 1 screen").click();
  await expect(screenElement(page, "Foundations").getByRole("heading")).toBeVisible();
  await design.write("screens/library/foundations.html", mobileScreen("Foundations", "<h1>Updated foundations</h1>"));
  await expect(screenElement(page, "Foundations").getByRole("heading")).toHaveText("Updated foundations");
  await expect(screenRows(page)).toHaveText(["Choose a space", "Foundations"]);

  await design.chmod("screens/booking", 0o755);

  await expect(screenRows(page)).toHaveText(["Choose a space", "Colors", "Foundations"]);
  await expect(navigationButton(page, "Library, 2 screens")).toHaveAttribute("aria-current", "page");
  await expect(screenElement(page, "Colors").getByRole("heading")).toBeVisible();
});

test("shows why the folder could not be read at the start, then shows its screens once it can", async ({ page }) => {
  const folder = await createDesignFolder({ "screens/booking/choose.html": mobileScreen("Choose a space") });
  const screensDir = path.join(folder.designDir, "screens");
  await chmod(screensDir, 0o000);
  try {
    const studio = await startStudio(folder.designDir);
    try {
      await page.goto(studio.url);
      await expect(page.getByRole("alert")).toContainText(/Could not read the design folder: .*EACCES/);
      await expect(page.getByText("No HTML screens found.")).toHaveCount(0);

      // Restoring access gives no file event. The next timed read finds it.
      await chmod(screensDir, 0o755);
      await expect(screenRows(page)).toHaveText(["Choose a space"]);
      await expect(screenElement(page, "Choose a space").getByRole("heading")).toBeVisible();
      await expect(page.getByRole("alert")).toHaveCount(0);
    } finally {
      await studio.stop();
    }
  } finally {
    await chmod(screensDir, 0o755);
    await folder.dispose();
  }
});

test("follows screens added and edited in the folder that a screens link names", async ({ page }) => {
  const folder = await createDesignFolder({ "layouts/home.html": mobileScreen("Home") });
  try {
    await symlink(path.join(folder.designDir, "layouts"), path.join(folder.designDir, "screens"));
    const studio = await startStudio(folder.designDir);
    try {
      await page.goto(studio.url);
      await expect(screenRows(page)).toHaveText(["Home"]);
      await expect(screenElement(page, "Home").getByRole("heading")).toBeVisible();

      await writeFile(path.join(folder.designDir, "layouts/new.html"), mobileScreen("New"));
      await expect(screenRows(page)).toHaveText(["Home", "New"]);
      await expect(screenElement(page, "New").getByRole("heading")).toHaveText("New");

      await writeFile(path.join(folder.designDir, "layouts/new.html"), mobileScreen("New", "<h1>Edited</h1>"));
      await expect(screenElement(page, "New").getByRole("heading")).toHaveText("Edited");
    } finally {
      await studio.stop();
    }
  } finally {
    await folder.dispose();
  }
});

test("fits the first screen that appears in an empty folder", async ({ page, openDesign }) => {
  const design = await openDesign({}, ["screens"]);
  await expect(page.getByRole("status")).toContainText("No HTML screens found.");
  const initial = await viewTransform(page);

  await design.write("screens/first.html", mobileScreen("First"));

  await expect(screenFigure(page, "First")).toBeVisible();
  await expect.poll(() => viewTransform(page)).not.toBe(initial);
  const fitted = await viewTransform(page);
  await page.getByRole("toolbar", { name: "Canvas zoom controls" }).getByRole("button", { name: "Fit", exact: true }).click();
  expect(await viewTransform(page)).toBe(fitted);
});

test("releases screen stylesheets after reloads, filtering, and removal", async ({ page, openDesign }) => {
  const styled = (title: string, color: string) => screenHtml({ title, meta: [widthTag("360"), heightTag("700")], css: `h1 { color:${color} }`, body: `<h1>${title}</h1>` });
  const design = await openDesign({
    // A parent page shows both screens; each child page shows one.
    "screens/app/first/a.html": styled("First", "rgb(100,0,0)"),
    "screens/app/second/b.html": styled("Second", "rgb(0,100,0)"),
  });
  await expect(page.locator("[data-ad-screen]")).toHaveCount(2);
  const sheets = () => page.evaluate(() => document.adoptedStyleSheets.length);
  const initial = await sheets();
  for (const title of ["Updated once", "Updated twice"]) {
    await design.write("screens/app/first/a.html", styled(title, "rgb(100,0,0)"));
    await expect(screenElement(page, title)).toBeVisible();
    await expect.poll(sheets).toBe(initial);
    await expect(screenElement(page, "Second").getByRole("heading")).toHaveCSS("color", "rgb(0, 100, 0)");
  }
  await navigationButton(page, "First, 1 screen").click();
  await expect(page.locator("[data-ad-screen]")).toHaveCount(1);
  await expect.poll(sheets).toBe(initial - 1);
  await navigationButton(page, "App, 2 screens").click();
  await expect(page.locator("[data-ad-screen]")).toHaveCount(2);
  await expect.poll(sheets).toBe(initial);
  await design.remove("screens/app/first/a.html");
  await expect(page.locator("[data-ad-screen]")).toHaveCount(1);
  await expect.poll(sheets).toBe(initial - 1);
  await expect(screenElement(page, "Second").getByRole("heading")).toHaveCSS("color", "rgb(0, 100, 0)");
});

test("reads everything again when the command restarts after files changed", async ({ page, openDesign }) => {
  const design = await openDesign({
    "screens/home.html": mobileScreen("Home", "<h1>Before the restart</h1>"),
  });
  await expect(screenElement(page, "Home").getByRole("heading", { name: "Before the restart" })).toBeVisible();
  // No change before the stop, so the restarted process sends the same revision as the first.
  await design.studio.stop();
  await design.write("screens/home.html", mobileScreen("Home", "<h1>After the restart</h1>"));

  const port = new URL(design.studio.url).port;
  const restarted = await startCli([design.folder.designDir, "--port", port], path.dirname(design.folder.designDir));
  try {
    // The page reconnects by itself, after the EventSource retry delay.
    await expect(screenElement(page, "Home").getByRole("heading", { name: "After the restart" })).toBeVisible({ timeout: 15_000 });
  } finally {
    await restarted.stop();
  }
});
