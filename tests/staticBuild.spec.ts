import { mkdir, readFile, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Locator, type Page } from "@playwright/test";
import { createDesignFolder, snapshotTree, type DesignFiles, type DisposableDesignFolder } from "./support/designFolder.js";
import { sampleColors, sampleDesignFiles, sampleScreenTitle } from "./support/sampleScreen.js";
import { heightTag, screenElement, screenFigure, screenHtml, widthTag } from "./support/screenSources.js";
import { startStaticServer, type StaticServer } from "./support/staticServer.js";
import { runCli, startStudio } from "./support/studioProcess.js";

/**
 * `access-design build` writes `.design/index.html`. These tests serve the
 * whole design folder with an ordinary static file server and use the canvas
 * in a browser, with no Access Design process running.
 */

// The sample screen brings shared CSS, an imported stylesheet, a local font, and local images.
async function staticDesignFiles(): Promise<DesignFiles> {
  return {
    ...(await sampleDesignFiles()),
    "screens/booking/mobile/start.html": screenHtml({ title: "Start", meta: [widthTag("390"), heightTag("600")] }),
    "screens/overview.html": screenHtml({ title: "Overview", meta: [widthTag("800"), heightTag("500")] }),
  };
}

const emptyPages = ["screens/drafts"];

const navigationButton = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Folder pages" }).getByRole("button", { name, exact: true });

/** The frame label, not a figcaption inside the screen. */
const frameLabel = (page: Page, name: string) => screenFigure(page, name).locator(":scope > figcaption");

/** Opens the canvas at `entry`, a path relative to the served folder. Studio shows the first page. */
async function openStaticCanvas(page: Page, server: StaticServer, screenCount: number, entry = ""): Promise<void> {
  await page.goto(new URL(entry, server.url).href);
  await expect(page.locator("[data-ad-screen]")).toHaveCount(screenCount);
  await page.evaluate(() => document.fonts.ready);
}

test("builds an entry document that shows pages, screen names, and sizes from a static server", async ({ page }) => {
  const folder = await createDesignFolder(await staticDesignFiles(), emptyPages);
  const server = await startStaticServer(folder.designDir);
  try {
    const before = await snapshotTree(folder.designDir);
    const result = await runCli(["build", ".design"], folder.projectDir);
    expect(result.stderr).toBe("");
    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("index.html");

    // Only the entry document is new. No other file changed.
    const after = await snapshotTree(folder.designDir);
    const { "index.html": entry, ...rest } = after;
    expect(entry).toBeDefined();
    expect(rest).toEqual(before);

    await openStaticCanvas(page, server, 2);
    await expect(navigationButton(page, "Booking, 2 screens")).toHaveAttribute("aria-current", "page");
    await expect(navigationButton(page, "Mobile, 1 screen")).toBeVisible();
    await expect(navigationButton(page, "Drafts, 0 screens")).toBeVisible();
    await expect(navigationButton(page, "Uncategorized, 1 screen")).toBeVisible();
    await expect(frameLabel(page, sampleScreenTitle)).toHaveText(`${sampleScreenTitle}390 × 844`);
    await expect(frameLabel(page, "Start")).toHaveText("Start390 × 600");
    await navigationButton(page, "Uncategorized, 1 screen").click();
    await expect(frameLabel(page, "Overview")).toHaveText("Overview800 × 500");
  } finally {
    await server.close();
    await folder.dispose();
  }
});

interface BuiltCanvas {
  folder: DisposableDesignFolder;
  server: StaticServer;
  /** Responses with an error status, recorded from the first navigation. */
  failedResponses: string[];
  /** File hashes taken right after the build. */
  builtTree: Record<string, string>;
}

/**
 * Creates a design folder, builds it with the CLI, serves it below `mountPath`,
 * and opens the canvas at `entry`, a path relative to the served folder.
 */
async function openBuiltCanvas(page: Page, files: DesignFiles, mountPath = "/", entry = ""): Promise<BuiltCanvas> {
  const folder = await createDesignFolder(files, emptyPages);
  const result = await runCli(["build"], folder.projectDir);
  expect(result.exitCode, result.stderr).toBe(0);
  const builtTree = await snapshotTree(folder.designDir);
  const server = await startStaticServer(folder.designDir, mountPath);
  const failedResponses: string[] = [];
  page.on("response", (response) => {
    if (response.status() >= 400) failedResponses.push(`${response.status()} ${response.url()}`);
  });
  await openStaticCanvas(page, server, 2, entry);
  return { folder, server, failedResponses, builtTree };
}

async function closeBuiltCanvas({ folder, server }: BuiltCanvas): Promise<void> {
  await server.close();
  await folder.dispose();
}

/** Checks that the sample screen got its shared and imported CSS, its font, and its images. */
async function expectSampleResources(screen: Locator): Promise<void> {
  const heading = screen.getByRole("heading", { name: "Find your rhythm" });
  await expect(heading).toHaveCSS("color", sampleColors.text);
  await expect(heading).toHaveCSS("font-family", /"?Fixture Script"?, serif/);
  // The accent colour comes from the stylesheet that the shared theme imports.
  await expect(screen.getByRole("button", { name: "Choose this space" })).toHaveCSS("background-color", sampleColors.accent);
  const fontStatus = await screen.page().evaluate(() =>
    [...document.fonts].filter((face) => face.family.replace(/"/g, "") === "Fixture Script").map((face) => face.status),
  );
  expect(fontStatus).toEqual(["loaded"]);
  const image = screen.getByRole("img", { name: "Common Ground mark" });
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(30);
}

// Hosts answer a folder URL with or without a trailing `/`, and some do not redirect.
const entryUrls = [
  { mountPath: "/", entry: "" },
  { mountPath: "/team/designs/", entry: "" },
  { mountPath: "/team/designs/", entry: "../designs" },
  { mountPath: "/team/designs/", entry: "index.html" },
];

for (const { mountPath, entry } of entryUrls) {
  const entryPath = new URL(entry, `http://host${mountPath}`).pathname;
  test(`loads screens, shared CSS, imports, fonts, and images by reference from ${entryPath}, with no Access Design endpoints`, async ({ page }) => {
    const canvas = await openBuiltCanvas(page, await staticDesignFiles(), mountPath, entry);
    try {
      await expectSampleResources(screenElement(page, sampleScreenTitle));
      expect(canvas.failedResponses).toEqual([]);
      // Everything comes from files below the hosting path. Nothing asks for the local API or events.
      expect(canvas.server.requests[0]).toBe(entryPath);
      const files = canvas.server.requests.slice(1).map((request) => {
        expect(request.startsWith(mountPath), request).toBe(true);
        return request.slice(mountPath.length);
      });
      expect(files.length).toBeGreaterThan(0);
      for (const file of files) expect(file, file).not.toMatch(/^(api|design)\//);
      // The entry document is the only canvas file a host needs.
      expect(files.filter((file) => !/^(screens|shared|images|fonts)\//.test(file))).toEqual([]);
    } finally {
      await closeBuiltCanvas(canvas);
    }
  });
}

type Box = { x: number; y: number; width: number; height: number };

/** Frame boxes on the page and the boxes and styles of sample elements, relative to their screen. */
function readLayout(page: Page) {
  return page.evaluate(() => {
    const round = (value: number): number => Math.round(value * 2) / 2;
    const box = (element: Element, origin = { x: 0, y: 0 }): Box => {
      const rect = element.getBoundingClientRect();
      return { x: round(rect.x - origin.x), y: round(rect.y - origin.y), width: round(rect.width), height: round(rect.height) };
    };
    // Screen frames, not figures inside the screens.
    const frames = Object.fromEntries(
      [...document.querySelectorAll("figure")]
        .filter((figure) => !figure.closest("[data-ad-screen]"))
        .map((figure) => [figure.querySelector(":scope > figcaption")?.textContent, box(figure)]),
    );
    const screen = document.querySelector("[data-ad-screen='screens/booking/home.html']");
    if (!screen) throw new Error("The sample screen is missing.");
    const origin = screen.getBoundingClientRect();
    const elements = ["header", "h1", ".lede", "img.mark", "button.primary", 'input[type="text"]'].map((selector) => {
      const element = screen.querySelector(selector);
      if (!element) throw new Error(`Missing ${selector}`);
      const style = getComputedStyle(element);
      return {
        selector,
        box: box(element, origin),
        style: [style.fontFamily, style.fontSize, style.color, style.backgroundColor, style.outlineColor, style.lineHeight],
      };
    });
    return { frames, elements };
  });
}

test("places, sizes, and styles screens like the local canvas, with inert previews", async ({ page, browser }) => {
  const files = await staticDesignFiles();
  const live = await createDesignFolder(files, emptyPages);
  const studio = await startStudio(live.designDir);
  const livePage = await browser.newPage({ viewport: page.viewportSize() ?? undefined });
  let liveLayout;
  try {
    await livePage.goto(studio.url);
    await expect(livePage.locator("[data-ad-screen]")).toHaveCount(2);
    await livePage.evaluate(() => document.fonts.ready);
    await expectSampleResources(screenElement(livePage, sampleScreenTitle));
    liveLayout = await readLayout(livePage);
    expect(Object.keys(liveLayout.frames)).toHaveLength(2);
  } finally {
    await livePage.close();
    await studio.stop();
    await live.dispose();
  }

  const canvas = await openBuiltCanvas(page, files);
  try {
    const screen = screenElement(page, sampleScreenTitle);
    await expectSampleResources(screen);
    expect(await readLayout(page)).toEqual(liveLayout);

    // Screen scripts do not run, and links, buttons, and fields do nothing.
    const canvasUrl = page.url();
    await screen.getByRole("link", { name: "See elsewhere" }).click();
    await screen.getByRole("button", { name: "Choose this space" }).click();
    await screen.getByRole("checkbox", { name: "Agree" }).click();
    expect(page.url()).toBe(canvasUrl);
    await expect(screen.getByRole("checkbox", { name: "Agree" })).not.toBeChecked();
    expect(await page.evaluate(() => Reflect.get(window, "__screenScriptRan"))).toBeUndefined();
    expect(canvas.server.requests.filter((request) => /elsewhere|submitted/.test(request))).toEqual([]);
  } finally {
    await closeBuiltCanvas(canvas);
  }
});

const toolbarButton = (page: Page, name: string): Locator =>
  page.getByRole("toolbar", { name: "Canvas zoom controls" }).getByRole("button", { name, exact: true });
const zoomLabel = (page: Page): Locator => page.getByRole("toolbar", { name: "Canvas zoom controls" }).locator(".zoom-label");

async function frameBox(page: Page, name: string): Promise<Box> {
  const box = await screenFigure(page, name).boundingBox();
  if (!box) throw new Error(`${name} has no box.`);
  return box;
}

test("navigates pages, focuses screens, pans, zooms, and fits without a local process", async ({ page }) => {
  const canvas = await openBuiltCanvas(page, await staticDesignFiles());
  try {
    const fitted = await zoomLabel(page).textContent();

    await toolbarButton(page, "Fit").click();
    await expect(zoomLabel(page)).toHaveText(fitted ?? "");
    const before = await frameBox(page, "Start");
    const canvasBox = await page.getByRole("main", { name: "Canvas" }).boundingBox();
    if (!canvasBox) throw new Error("The canvas has no box.");
    const start = { x: canvasBox.x + canvasBox.width - 40, y: canvasBox.y + canvasBox.height - 40 };
    await page.mouse.move(start.x, start.y);
    await page.mouse.down();
    await page.mouse.move(start.x - 120, start.y - 60, { steps: 4 });
    await page.mouse.up();
    const panned = await frameBox(page, "Start");
    expect(panned.x).toBeCloseTo(before.x - 120, 0);
    expect(panned.y).toBeCloseTo(before.y - 60, 0);

    await toolbarButton(page, "Zoom in").click();
    await expect(zoomLabel(page)).not.toHaveText(fitted ?? "");
    expect((await frameBox(page, "Start")).width).toBeGreaterThan(panned.width);

    await toolbarButton(page, "Fit").click();
    await expect(zoomLabel(page)).toHaveText(fitted ?? "");
    expect(await frameBox(page, "Start")).toEqual(before);

    // A collapsed screen list stays collapsed after a reload of the built canvas.
    await navigationButton(page, "Screens in Uncategorized").click();
    await expect(navigationButton(page, "Overview")).toHaveCount(0);
    await page.reload();
    await expect(navigationButton(page, "Screens in Uncategorized")).toHaveAttribute("aria-expanded", "false");
    await expect(navigationButton(page, "Overview")).toHaveCount(0);
    await navigationButton(page, "Screens in Uncategorized").click();
    await expect(navigationButton(page, "Overview")).toBeVisible();

    await navigationButton(page, "Mobile, 1 screen").click();
    await expect(page.locator("[data-ad-screen]")).toHaveCount(1);
    await expect(screenFigure(page, "Start")).toBeVisible();
    await navigationButton(page, "Drafts, 0 screens").click();
    await expect(page.getByText("No screens on this page.")).toBeVisible();

    // A screen on another page shows with its own page.
    await navigationButton(page, "Overview").click();
    await expect(screenFigure(page, "Overview")).toHaveAttribute("aria-current", "true");
    await expect(navigationButton(page, "Overview")).toHaveAttribute("aria-current", "true");
    await expect(navigationButton(page, "Uncategorized, 1 screen")).toHaveAttribute("aria-current", "page");
    await page.keyboard.press("Escape");
    await expect(screenFigure(page, "Overview")).not.toHaveAttribute("aria-current");

    expect(canvas.failedResponses).toEqual([]);
    // Viewing writes nothing, including the entry document.
    expect(await snapshotTree(canvas.folder.designDir)).toEqual(canvas.builtTree);
  } finally {
    await closeBuiltCanvas(canvas);
  }
});

test("a shared link opens the same page and screen from a hosting sub-path, with spaces and Unicode in paths", async ({ page, context }) => {
  const files = {
    ...(await staticDesignFiles()),
    "screens/café menu/plat du jour.html": screenHtml({ title: "Plat du jour", meta: [widthTag("390"), heightTag("600")] }),
  };
  const canvas = await openBuiltCanvas(page, files, "/team/designs/");
  try {
    await navigationButton(page, "Plat du jour").click();
    await expect(page).toHaveURL(/\/team\/designs\/#page=caf%C3%A9%20menu&screen=screens\/caf%C3%A9%20menu\/plat%20du%20jour\.html$/);
    const shared = await context.newPage();
    await shared.goto(page.url());
    await expect(navigationButton(shared, "Café menu, 1 screen")).toHaveAttribute("aria-current", "page");
    await expect(screenFigure(shared, "Plat du jour")).toHaveAttribute("aria-current", "true");
    await expect(screenFigure(shared, "Plat du jour")).toBeInViewport({ ratio: 0.99 });
    await shared.close();
    expect(canvas.failedResponses).toEqual([]);
  } finally {
    await closeBuiltCanvas(canvas);
  }
});

test("a rebuild replaces the entry document and refreshes screens that were added, moved, removed, renamed, or resized", async ({ page }) => {
  const folder = await createDesignFolder({
    "screens/one/alpha.html": screenHtml({ title: "Alpha", meta: [widthTag("400"), heightTag("300")] }),
    "screens/one/beta.html": screenHtml({ title: "Beta", meta: [widthTag("500"), heightTag("300")] }),
    "screens/gamma.html": screenHtml({ title: "Gamma", meta: [widthTag("600"), heightTag("300")] }),
  });
  const server = await startStaticServer(folder.designDir);
  try {
    expect((await runCli(["build"], folder.projectDir)).exitCode).toBe(0);
    await openStaticCanvas(page, server, 2);
    await expect(navigationButton(page, "One, 2 screens")).toHaveAttribute("aria-current", "page");
    await expect(navigationButton(page, "Gamma")).toBeVisible();
    await navigationButton(page, "Uncategorized, 1 screen").click();
    await expect(frameLabel(page, "Gamma")).toHaveText("Gamma600 × 300");

    const design = (file: string): string => path.join(folder.designDir, file);
    await rm(design("screens/one/alpha.html"));
    await mkdir(design("screens/two"));
    await rename(design("screens/one/beta.html"), design("screens/two/beta.html"));
    await writeFile(design("screens/gamma.html"), screenHtml({ title: "Gamma renamed", meta: [widthTag("700"), heightTag("350")] }));
    await writeFile(design("screens/two/delta.html"), screenHtml({ title: "Delta", meta: [widthTag("320"), heightTag("480")] }));
    const before = await snapshotTree(folder.designDir);

    const rebuild = await runCli(["build", ".design"], folder.projectDir);
    expect(rebuild.stderr).toBe("");
    expect(rebuild.exitCode).toBe(0);
    const { "index.html": entry, ...rest } = await snapshotTree(folder.designDir);
    expect(entry).not.toBe(before["index.html"]);
    expect({ ...rest, "index.html": before["index.html"] }).toEqual(before);

    await page.reload();
    // The reload keeps the page that the URL names.
    await expect(navigationButton(page, "Uncategorized, 1 screen")).toHaveAttribute("aria-current", "page");
    await navigationButton(page, "One, 0 screens").click();
    await expect(page.getByText("No screens on this page.")).toBeVisible();
    await expect(screenFigure(page, "Alpha")).toHaveCount(0);
    await navigationButton(page, "Two, 2 screens").click();
    await expect(page.locator("[data-ad-screen]")).toHaveCount(2);
    await expect(frameLabel(page, "Beta")).toHaveText("Beta500 × 300");
    await expect(frameLabel(page, "Delta")).toHaveText("Delta320 × 480");
    await navigationButton(page, "Uncategorized, 1 screen").click();
    await expect(frameLabel(page, "Gamma renamed")).toHaveText("Gamma renamed700 × 350");
    // Frames read their own source. The Pages panel shows the names that the build wrote.
    await expect(navigationButton(page, "Gamma renamed")).toBeVisible();
    await expect(navigationButton(page, "Gamma")).toHaveCount(0);
    await expect(navigationButton(page, "Delta")).toBeVisible();
    // The entry document beside the screens is never listed as a screen.
    await expect(page.getByRole("navigation", { name: "Folder pages" }).getByRole("button", { name: /index/i })).toHaveCount(0);
  } finally {
    await server.close();
    await folder.dispose();
  }
});

test("refuses to replace an authored entry document and changes no file", async () => {
  const authored = "<!doctype html>\n<title>Our design index</title>\r\n<p>Hand-written.</p>\n";
  const folder = await createDesignFolder({
    "index.html": authored,
    "screens/home.html": screenHtml({ title: "Home" }),
  });
  try {
    const before = await snapshotTree(folder.designDir);
    const result = await runCli(["build", ".design"], folder.projectDir);
    expect(result.exitCode).toBe(1);
    expect(result.stdout).toBe("");
    expect(result.stderr).toContain(`${path.join(folder.designDir, "index.html")} was not written by access-design build`);
    expect(await snapshotTree(folder.designDir)).toEqual(before);
    expect(await readFile(path.join(folder.designDir, "index.html"), "utf8")).toBe(authored);
  } finally {
    await folder.dispose();
  }
});
