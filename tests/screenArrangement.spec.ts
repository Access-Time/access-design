import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test as base, type Page } from "@playwright/test";
import { createDesignFolder, snapshotTree, type DesignFiles, type DisposableDesignFolder } from "./support/designFolder.js";
import { heightTag, screenDiagnostics, screenFigure, screenHtml, widthTag } from "./support/screenSources.js";
import { startStaticServer } from "./support/staticServer.js";
import { runCli, startStudio, type RunningStudio } from "./support/studioProcess.js";

/**
 * Screen arrangement: each page places its screens on a grid from the
 * access-design-row and access-design-column metadata in their heads.
 *
 * Placement rules: origin (40, 70), 90 px between occupied rows and columns,
 * and a 33 px frame label above each screen body. A column is as wide as its
 * widest screen. A row is as high as its tallest screen plus the label.
 */
interface LiveDesign {
  folder: DisposableDesignFolder;
  studio: RunningStudio;
  write(relativePath: string, contents: string): Promise<void>;
}

type OpenLiveDesign = (files: DesignFiles) => Promise<LiveDesign>;

const test = base.extend<{ openDesign: OpenLiveDesign }>({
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
          folder,
          studio,
          write: async (relativePath, contents) => {
            const target = path.join(folder.designDir, relativePath);
            await mkdir(path.dirname(target), { recursive: true });
            await writeFile(target, contents);
          },
        };
      });
    } finally {
      for (const cleanup of cleanups.reverse()) await cleanup();
    }
  },
});

test.use({ viewport: { width: 1600, height: 1000 } });

const rowTag = (content: string): string => `<meta name="access-design-row" content="${content}">`;
const columnTag = (content: string): string => `<meta name="access-design-column" content="${content}">`;

/** A screen of `width` × `height` that shows `title` as a heading. */
const sizedScreen = (title: string, width: number, height: number, meta: string[] = [], body = `<h1>${title}</h1>`): string =>
  screenHtml({ title, meta: [widthTag(String(width)), heightTag(String(height)), ...meta], body });

/**
 * The top-left corner of each frame, label included, in canvas pixels. Read
 * from layout, so pan and zoom do not change it.
 */
async function framePositions(page: Page, names: readonly string[]): Promise<Record<string, [number, number]>> {
  const positions: Record<string, [number, number]> = {};
  for (const name of names) {
    const figure = screenFigure(page, name);
    await figure.locator("[data-ad-screen]").waitFor();
    positions[name] = await figure.evaluate((element) => {
      const slot = element.parentElement as HTMLElement;
      return [slot.offsetLeft, slot.offsetTop] as [number, number];
    });
  }
  return positions;
}

// Flow page. Columns: 0 (Top, Explicit: 300), 1 (Automatic: 300), 2 (Below: 200)
// start at x = 40, 430, 820. Rows: -1 (Top: 400 + 33), 0 (433), 1 start at
// y = 70, 593, 1116.
const flowFiles: DesignFiles = {
  // No metadata: row 0, the first column that Explicit does not reserve.
  "screens/flow/a-automatic.html": sizedScreen("Automatic", 300, 400),
  "screens/flow/b-explicit.html": sizedScreen("Explicit", 300, 400, [columnTag("0")]),
  "screens/flow/c-top.html": sizedScreen("Top", 300, 400, [rowTag("-1")]),
  "screens/flow/d-below.html": sizedScreen("Below", 200, 100, [rowTag("1"), columnTag("2")]),
};
const flowNames = ["Automatic", "Explicit", "Top", "Below"] as const;
const flowPositions = {
  Automatic: [430, 593],
  Explicit: [40, 593],
  Top: [40, 70],
  Below: [820, 1116],
};

test("arranges a page's screens by row and column from head metadata, and writes no file", async ({ page, openDesign }) => {
  const design = await openDesign(flowFiles);
  const before = await snapshotTree(design.folder.designDir);

  expect(await framePositions(page, flowNames)).toEqual(flowPositions);

  expect(await snapshotTree(design.folder.designDir)).toEqual(before);
});

const viewTransform = (page: Page): Promise<string> =>
  page.locator(".canvas-world").evaluate((world: HTMLElement) => world.style.transform);

type Box = { x: number; y: number; width: number; height: number };

/** On-page boxes of every frame and of every frame's diagnostics list. */
function frameBoxes(page: Page) {
  return page.locator(".canvas-world").evaluate((world) => {
    const box = (element: Element): Box => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height };
    };
    return [...world.querySelectorAll(":scope figure.screen-frame")].map((figure) => ({
      name: figure.querySelector(":scope > figcaption span")?.textContent ?? "",
      frame: box(figure),
      diagnostics: [...figure.querySelectorAll(":scope > .screen-diagnostics")].map(box),
    }));
  });
}

const overlaps = (a: Box, b: Box): boolean =>
  a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;

/** No frame or diagnostics list overlaps another frame or its diagnostics. */
async function expectNoOverlap(page: Page): Promise<void> {
  const frames = await frameBoxes(page);
  for (const [index, one] of frames.entries()) {
    for (const other of frames.slice(index + 1)) {
      for (const a of [one.frame, ...one.diagnostics]) {
        for (const b of [other.frame, ...other.diagnostics]) {
          expect(overlaps(a, b), `${one.name} overlaps ${other.name}`).toBe(false);
        }
      }
    }
  }
}

test("follows saved metadata and size edits, shows arrangement errors, and recovers, without moving the view", async ({
  page,
  openDesign,
}) => {
  const design = await openDesign(flowFiles);
  const positions = () => framePositions(page, flowNames);
  expect(await positions()).toEqual(flowPositions);
  const view = await viewTransform(page);

  // Below moves up beside Top. Column 1 stays 300 wide (Automatic).
  await design.write("screens/flow/d-below.html", sizedScreen("Below", 200, 100, [rowTag("-1"), columnTag("1")]));
  await expect.poll(positions).toEqual({ Automatic: [430, 593], Explicit: [40, 593], Top: [40, 70], Below: [430, 70] });

  // Top grows to 600: row 0 starts at 70 + 633 + 90 = 793.
  await design.write("screens/flow/c-top.html", sizedScreen("Top", 300, 600, [rowTag("-1")]));
  const arranged = { Automatic: [430, 793], Explicit: [40, 793], Top: [40, 70], Below: [430, 70] };
  await expect.poll(positions).toEqual(arranged);
  expect(await viewTransform(page)).toBe(view);

  // An invalid column: the new content shows, and Explicit takes the next free row 0 column after Automatic.
  await design.write("screens/flow/b-explicit.html", sizedScreen("Explicit", 300, 400, [columnTag("1.5")], "<h1>Version two</h1>"));
  await expect(screenDiagnostics(page, "Explicit")).toHaveText([
    'access-design-column has the value "1.5". Use a whole number without units, such as "0" or "-1".',
  ]);
  await expect(screenFigure(page, "Explicit").getByRole("heading", { name: "Version two" })).toBeVisible();
  await expect.poll(positions).toEqual({ Automatic: [40, 793], Explicit: [430, 793], Top: [40, 70], Below: [430, 70] });
  await expectNoOverlap(page);

  // Fixing the source clears the diagnostics and applies the arrangement.
  await design.write("screens/flow/b-explicit.html", sizedScreen("Explicit", 300, 400, [columnTag("0")], "<h1>Version three</h1>"));
  await expect(screenFigure(page, "Explicit").getByRole("heading", { name: "Version three" })).toBeVisible();
  await expect(screenDiagnostics(page, "Explicit")).toHaveCount(0);
  await expect.poll(positions).toEqual(arranged);

  // Automatic declares Below's cell: neither wins, both move to automatic row 0 columns.
  await design.write("screens/flow/a-automatic.html", sizedScreen("Automatic", 300, 400, [rowTag("-1"), columnTag("1")]));
  const conflict =
    "Row -1, column 1 is declared by 2 screens: screens/flow/a-automatic.html, screens/flow/d-below.html. Give each screen its own cell.";
  await expect(screenDiagnostics(page, "Automatic")).toHaveText([conflict]);
  await expect(screenDiagnostics(page, "Below")).toHaveText([conflict]);
  await expect.poll(positions).toEqual({ Automatic: [430, 793], Explicit: [40, 793], Top: [40, 70], Below: [820, 793] });
  await expectNoOverlap(page);

  await design.write("screens/flow/a-automatic.html", sizedScreen("Automatic", 300, 400));
  await expect(screenDiagnostics(page, "Automatic")).toHaveCount(0);
  await expect(screenDiagnostics(page, "Below")).toHaveCount(0);
  await expect.poll(positions).toEqual(arranged);
  expect(await viewTransform(page)).toBe(view);
});

test("keeps frame diagnostics inside the frame, clear of the next row", async ({ page, openDesign }) => {
  await openDesign({
    // A narrow screen with two long diagnostics, more than the 90 px gap below it can hold.
    "screens/stack/a-narrow.html": sizedScreen("Narrow", 150, 300, [rowTag("x"), columnTag("y")]),
    "screens/stack/b-under.html": sizedScreen("Under", 150, 300, [rowTag("1")]),
  });
  await expect(screenDiagnostics(page, "Narrow")).toHaveCount(2);
  expect(await framePositions(page, ["Narrow", "Under"])).toEqual({ Narrow: [40, 70], Under: [40, 493] });
  await expectNoOverlap(page);
  const [narrow] = (await frameBoxes(page)).filter((frame) => frame.name === "Narrow");
  for (const list of narrow?.diagnostics ?? []) {
    expect(list.y + list.height).toBeLessThanOrEqual(narrow!.frame.y + narrow!.frame.height + 0.5);
  }
});

test("long diagnostics on a short screen leave most of its content visible and keep their full text", async ({ page, openDesign }) => {
  // Two long messages need more height than this 120 px body has.
  await openDesign({ "screens/short.html": sizedScreen("Short", 320, 120, [rowTag("first"), columnTag("second")]) });
  const messages = [
    'access-design-row has the value "first". Use a whole number without units, such as "0" or "-1".',
    'access-design-column has the value "second". Use a whole number without units, such as "0" or "-1".',
  ];
  await expect(screenDiagnostics(page, "Short")).toHaveText(messages);
  const figure = screenFigure(page, "Short");
  const list = figure.getByRole("list", { name: "Screen diagnostics" });
  await expect(list).toHaveAttribute("title", messages.join("\n"));

  const body = await figure.locator(".screen-host").boundingBox();
  const covered = await list.boundingBox();
  if (!body || !covered) throw new Error("No screen body or diagnostics list");
  expect(covered.height).toBeLessThan(body.height / 2);

  // The heading at the top of the body is not under the list.
  const heading = await figure.getByRole("heading", { name: "Short" }).boundingBox();
  if (!heading) throw new Error("No heading");
  const hit = await page.evaluate(
    ([x, y]) => {
      const element = document.elementFromPoint(x, y);
      return { inBody: element?.closest(".screen-host") !== null, inList: element?.closest(".screen-diagnostics") !== null };
    },
    [heading.x + heading.width / 2, heading.y + heading.height / 2] as const,
  );
  expect(hit).toEqual({ inBody: true, inList: false });
});

const navigationButton = (page: Page, name: string) =>
  page.getByRole("navigation", { name: "Folder pages" }).getByRole("button", { name, exact: true });

/** Every frame is inside the viewport and right of the Pages panel. */
async function expectAllFramesFitted(page: Page): Promise<void> {
  const panel = await page.getByRole("complementary", { name: "Page navigation" }).boundingBox();
  const viewport = page.viewportSize();
  if (!panel || !viewport) throw new Error("No panel or viewport");
  for (const { name, frame } of await frameBoxes(page)) {
    expect(frame.x, name).toBeGreaterThanOrEqual(panel.x + panel.width);
    expect(frame.y, name).toBeGreaterThanOrEqual(0);
    expect(frame.x + frame.width, name).toBeLessThanOrEqual(viewport.width);
    expect(frame.y + frame.height, name).toBeLessThanOrEqual(viewport.height);
  }
}

test("Fit and focus use the arranged frames, and resizing the browser keeps the arrangement", async ({ page, openDesign }) => {
  const design = await openDesign(flowFiles);
  expect(await framePositions(page, flowNames)).toEqual(flowPositions);
  await expectAllFramesFitted(page);

  // Below moves far down. Fit includes it at its new place.
  await design.write("screens/flow/d-below.html", sizedScreen("Below", 200, 100, [rowTag("4"), columnTag("2")]));
  await design.write("screens/flow/c-top.html", sizedScreen("Top", 300, 2400, [rowTag("-1")]));
  await expect.poll(() => framePositions(page, flowNames)).toEqual({
    Automatic: [430, 2593],
    Explicit: [40, 2593],
    Top: [40, 70],
    Below: [820, 3116],
  });
  await page.getByRole("toolbar", { name: "Canvas zoom controls" }).getByRole("button", { name: "Fit", exact: true }).click();
  await expectAllFramesFitted(page);

  await navigationButton(page, "Below").click();
  await expect(screenFigure(page, "Below")).toHaveAttribute("aria-current", "true");
  await expect(screenFigure(page, "Below")).toBeInViewport({ ratio: 0.99 });

  await page.setViewportSize({ width: 700, height: 500 });
  expect(await framePositions(page, flowNames)).toEqual({
    Automatic: [430, 2593],
    Explicit: [40, 2593],
    Top: [40, 70],
    Below: [820, 3116],
  });
});

// The nested Mobile page keeps its own grid. Its cell (0, 0) does not conflict
// with Explicit in Flow. Shown with Flow, its area starts right of Flow's last
// column: 820 + 200 + 90 = 1110. Its columns -1 and 0 are 390 wide, so column 0
// starts 480 px after column -1. Its row 0 is 633 high.
const nestedFiles: DesignFiles = {
  ...flowFiles,
  "screens/flow/mobile/a.html": sizedScreen("Mobile A", 390, 600, [rowTag("0"), columnTag("0")]),
  "screens/flow/mobile/b.html": sizedScreen("Mobile B", 390, 600, [rowTag("1")]),
  "screens/flow/mobile/c.html": sizedScreen("Mobile C", 390, 600, [columnTag("-1")]),
};
const nestedNames = [...flowNames, "Mobile A", "Mobile B", "Mobile C"] as const;
const withParent = {
  ...flowPositions,
  "Mobile A": [1590, 70],
  "Mobile B": [1590, 793],
  "Mobile C": [1110, 70],
};
const mobileOnly = { "Mobile A": [520, 70], "Mobile B": [520, 793], "Mobile C": [40, 70] };

async function expectNestedArrangement(page: Page): Promise<void> {
  await expect(page.locator("[data-ad-screen]")).toHaveCount(7);
  expect(await framePositions(page, nestedNames)).toEqual(withParent);
  await navigationButton(page, "Mobile, 3 screens").click();
  await expect(page.locator("[data-ad-screen]")).toHaveCount(3);
  expect(await framePositions(page, ["Mobile A", "Mobile B", "Mobile C"])).toEqual(mobileOnly);
}

test("live Studio and a static build served over plain HTTP arrange nested pages alike", async ({ page, openDesign }) => {
  const design = await openDesign(nestedFiles);
  await expectNestedArrangement(page);
  await design.studio.stop();

  const result = await runCli(["build"], design.folder.projectDir);
  expect(result.exitCode, result.stderr).toBe(0);
  const server = await startStaticServer(design.folder.designDir);
  try {
    await page.goto(server.url);
    await expectNestedArrangement(page);
  } finally {
    await server.close();
  }
});
