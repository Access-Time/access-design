import { chmod, mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test as base, type Locator, type Page } from "@playwright/test";
import { createDesignFolder, type DesignFiles, type DisposableDesignFolder } from "./support/designFolder.js";
import { heightTag, screenDiagnostics, screenElement, screenFigure, screenHtml, widthTag } from "./support/screenSources.js";
import { startViewer, type RunningViewer } from "./support/viewerProcess.js";

/**
 * Live updates: the author changes files in the design folder while the viewer
 * is open. Every test edits a disposable folder through ordinary file calls,
 * as an editor or an agent would.
 */
interface LiveDesign {
  folder: DisposableDesignFolder;
  viewer: RunningViewer;
  write(relativePath: string, contents: string | Buffer): Promise<void>;
  remove(relativePath: string): Promise<void>;
  move(from: string, to: string): Promise<void>;
  /** Changes the file mode, for example to make a file unreadable for a moment. */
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
        const viewer = await startViewer(folder.designDir);
        cleanups.push(() => viewer.stop());
        await page.goto(viewer.url);
        const inFolder = (relativePath: string): string => path.join(folder.designDir, relativePath);
        return {
          folder,
          viewer,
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

const mobileScreen = (title: string, body = `<h1>${title}</h1>`): string =>
  screenHtml({ title, meta: [widthTag("360"), heightTag("700")], body });

const navigation = (page: Page): Locator => page.getByRole("navigation", { name: "Folder pages" });
/** The accessible names of the page rows, such as "Booking, 2 screens". */
const pageRows = (page: Page): Promise<(string | null)[]> =>
  navigation(page)
    .locator("button.folder-row")
    .evaluateAll((rows) => rows.map((row) => row.getAttribute("aria-label")));
const screenRows = (page: Page): Locator => navigation(page).locator("button.screen-row");
const zoomLabel = (page: Page): Locator =>
  page.getByRole("toolbar", { name: "Canvas zoom controls" }).locator(".zoom-label");

/** The on-screen box of one screen figure. */
async function figureBox(page: Page, name: string): Promise<{ x: number; y: number; width: number; height: number }> {
  const box = await screenFigure(page, name).boundingBox();
  if (!box) throw new Error(`${name} is not shown.`);
  return box;
}

test("shows added, moved, and removed screens and folders without a reload", async ({ page, openDesign }) => {
  const design = await openDesign({ "screens/booking/choose.html": mobileScreen("Choose a space") });
  await expect(screenFigure(page, "Choose a space")).toBeVisible();
  const zoom = await zoomLabel(page).textContent();
  const chooseBox = await figureBox(page, "Choose a space");

  await design.write("screens/booking/reserve.html", mobileScreen("Reserve a desk"));
  await design.write("screens/library/foundations.html", mobileScreen("Foundations"));

  await expect.poll(() => pageRows(page)).toEqual(["All pages, 3 screens", "Booking, 2 screens", "Library, 1 screen"]);
  await expect(screenRows(page)).toHaveText(["Choose a space", "Reserve a desk", "Foundations"]);
  await expect(screenFigure(page, "Reserve a desk")).toBeVisible();
  await expect(screenFigure(page, "Foundations")).toBeVisible();

  await design.move("screens/booking/reserve.html", "screens/confirmation/reserve.html");
  await design.remove("screens/library");

  await expect.poll(() => pageRows(page)).toEqual([
    "All pages, 2 screens",
    "Booking, 1 screen",
    "Confirmation, 1 screen",
  ]);
  await expect(screenRows(page)).toHaveText(["Choose a space", "Reserve a desk"]);
  await expect(screenFigure(page, "Foundations")).toHaveCount(0);
  await expect(page.locator("[data-ad-screen]")).toHaveCount(2);
  await expect(page.getByRole("region", { name: "Confirmation" }).getByRole("figure", { name: "Reserve a desk" })).toBeVisible();

  // Live updates never move the view.
  await expect(zoomLabel(page)).toHaveText(zoom ?? "");
  expect(await figureBox(page, "Choose a space")).toEqual(chooseBox);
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
