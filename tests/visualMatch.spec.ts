import { expect, test as base, type Page } from "@playwright/test";
import { createDesignFolder, snapshotTree, type DisposableDesignFolder } from "./support/designFolder.js";
import { startStudio, type RunningStudio } from "./support/studioProcess.js";
import {
  comparisonDesignFiles,
  diffScreenshots,
  referenceChecksums,
  referencePageUrl,
} from "./support/visualReference.js";

/**
 * Compares Studio with the frozen, approved prototype. Both render the same
 * Common Ground sample: the prototype from its embedded copy, Studio from
 * the HTML-only comparison fixture. Viewport, device pixel ratio, fonts, and
 * panel state match; each step performs the same action in both pages.
 *
 * Each state is compared twice:
 * - Chrome geometry and computed styles must be equal for every Studio element
 *   that has a prototype counterpart. This catches small colour and size
 *   changes that a pixel threshold would allow.
 * - Whole-window screenshots must match within a small per-channel threshold.
 *   The threshold absorbs anti-aliasing at frame edges, and one known renderer
 *   difference: below its content, a screen shows its
 *   body background (#fafbf8) where the prototype shows white.
 *
 * Studio has no All pages row and opens on its first page, Booking. The
 * prototype opens on Booking from its URL, and its All pages row is hidden.
 * The prototype has no screen list arrows, no Collapse all pages control, and
 * no search field, so Studio's arrows, the slots that keep room for them, that
 * control, and the search field are hidden. The rows and the panel header then
 * match the prototype. The prototype also has no Show links toggle, so the
 * toggle and the separator before it are hidden.
 */
base.use({ viewport: { width: 1358, height: 1318 }, deviceScaleFactor: 2 });

/** Largest per-channel difference (0–255) that still counts as a match. */
const pixelThreshold = 16;
/** Pixels allowed above the threshold in a 2716 × 2636 screenshot. */
const allowedMismatches = 20;

interface Pair {
  reference: Page;
  studio: Page;
  folder: DisposableDesignFolder;
  running: RunningStudio;
  initialTree: Record<string, string>;
}

const test = base.extend<{ pair: Pair }>({
  pair: async ({ page, context }, use) => {
    const before = await referenceChecksums();
    expect(before.actual, "The reference must be the frozen snapshot").toEqual(before.expected);

    const folder = await createDesignFolder(await comparisonDesignFiles());
    const initialTree = await snapshotTree(folder.designDir);
    const running = await startStudio(folder.designDir);
    const reference = await context.newPage();
    try {
      await openReference(reference, "booking");
      await page.goto(running.url);
      await page.addStyleTag({ content: `${studioOnlyControls} { display: none !important; }` });
      await expect(page.locator("[data-ad-screen]")).toHaveCount(2);
      await settle(reference, page);
      await use({ reference, studio: page, folder, running, initialTree });
      expect(await snapshotTree(folder.designDir)).toEqual(initialTree);
    } finally {
      await running.stop();
      await folder.dispose();
      const after = await referenceChecksums();
      expect(after.actual, "The reference must stay unchanged").toEqual(after.expected);
    }
  },
});

/** The prototype's All pages row. Studio has no such row. */
const referenceAllPagesRow = '.folder-row[data-category="all"]';
/** Prototype page rows that Studio also has. */
const referencePageRows = `.folder-row:not(${referenceAllPagesRow})`;

/** Studio's screen list arrows, their slots, the Collapse all pages control, and the search field. The prototype has no such controls. */
const studioOnlyControls = ".screen-list-toggle, .tree-slot, .collapse-all, .page-search, .show-links-separator, .show-links-toggle";

/** Opens the prototype on `page` and hides its All pages row. The style survives navigation re-renders. */
async function openReference(reference: Page, page: string): Promise<void> {
  await reference.goto(`${referencePageUrl()}?page=${page}`);
  await reference.addStyleTag({ content: `${referenceAllPagesRow} { display: none !important; }` });
}

/** Waits for fonts and two animation frames, so the prototype's deferred Fit has run. */
async function settle(...pages: Page[]): Promise<void> {
  for (const page of pages) {
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
  }
}

/**
 * Prototype selectors and Studio elements that must look the same. The
 * world layer's own transform is not compared: the prototype keeps historical
 * coordinates when a page is chosen, while Studio places the shown screens
 * from the origin again. Fit and focus then give the same on-screen result,
 * which the frame boxes below check.
 */
const chromePairs: [name: string, reference: string, studio: string][] = [
  ["surface", "#surface", ".surface"],
  ["canvas", "#canvas", "main.canvas"],
  ["panel", "#page-panel", 'aside[aria-label="Page navigation"]'],
  ["panel heading", ".panel-heading", ".panel-heading"],
  ["panel toggle", "#panel-toggle", ".panel-heading button:not(.collapse-all)"],
  ["panel toggle icon", "#panel-toggle svg", ".panel-heading button:not(.collapse-all) svg"],
  ["panel title", ".panel-heading strong", ".panel-heading strong"],
  ["page list", "#page-list", "nav.page-list"],
  ["page rows", referencePageRows, ".folder-row"],
  ["page row icons", `${referencePageRows} .folder-icon`, ".folder-row .folder-icon"],
  ["page row icon shapes", `${referencePageRows} svg`, ".folder-row svg"],
  ["page row names", `${referencePageRows} .row-name`, ".folder-row .row-name"],
  ["page counts", `${referencePageRows} .count`, ".folder-row .count"],
  ["screen rows", ".screen-row", ".screen-row"],
  ["screen row icons", ".screen-row .folder-icon", ".screen-row .folder-icon"],
  ["screen row icon shapes", ".screen-row svg", ".screen-row svg"],
  ["screen row names", ".screen-row .row-name", ".screen-row .row-name"],
  ["toolbar", ".toolbar", '[role="toolbar"]'],
  ["toolbar buttons", ".toolbar button", ".toolbar button:not(.show-links-toggle)"],
  ["toolbar icons", ".toolbar svg", ".toolbar svg"],
  ["zoom label", "#zoom-label", ".zoom-label"],
  ["toolbar separator", ".toolbar .separator", ".toolbar .separator:not(.show-links-separator)"],
  ["frames", ".frame", ".screen-slot"],
  ["frame heads", ".frame-head", ".frame-head"],
  ["frame names", ".frame-head span:first-child", ".frame-head span:first-child"],
  ["frame sizes", ".frame-head span:last-child", ".frame-head span:last-child"],
  ["frame bodies", ".frame-body", ".screen-host"],
];

const styleProperties = [
  "display",
  "position",
  "fontFamily",
  "fontSize",
  "fontWeight",
  "fontVariantNumeric",
  "lineHeight",
  "letterSpacing",
  "textAlign",
  "color",
  "backgroundColor",
  "backgroundImage",
  "backgroundSize",
  "borderTopWidth",
  "borderTopColor",
  "borderBottomWidth",
  "borderBottomColor",
  "borderLeftWidth",
  "borderRadius",
  "boxShadow",
  "paddingTop",
  "paddingRight",
  "paddingBottom",
  "paddingLeft",
  "outlineStyle",
  "outlineWidth",
  "outlineColor",
  "transform",
  "cursor",
  "overflow",
  "zIndex",
  "opacity",
  "stroke",
  "strokeWidth",
  "whiteSpace",
] as const;

interface ElementFacts {
  text: string;
  box: [number, number, number, number];
  style: Record<string, string>;
}

/** Reads the text, on-screen box, and computed style of every element that matches each selector. */
function readChrome(page: Page, selectors: string[]): Promise<ElementFacts[][]> {
  return page.evaluate(
    ({ selectors, properties }) => {
      const round = (value: number): number => Math.round(value * 100) / 100;
      return selectors.map((selector) =>
        Array.from(document.querySelectorAll(selector), (element) => {
          const rect = element.getBoundingClientRect();
          const computed = getComputedStyle(element);
          const style: Record<string, string> = {};
          for (const property of properties) style[property] = computed.getPropertyValue(property.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`));
          // The prototype's Fit button text and every label are plain text; icons have none.
          const text = element.children.length === 0 || element.matches("button, .zoom-label") ? (element.textContent ?? "").trim() : "";
          return { text, box: [round(rect.x), round(rect.y), round(rect.width), round(rect.height)] as [number, number, number, number], style };
        }),
      );
    },
    { selectors, properties: [...styleProperties] },
  );
}

async function expectChromeToMatch(pair: Pair, state: string): Promise<void> {
  const reference = await readChrome(pair.reference, chromePairs.map(([, selector]) => selector));
  const studio = await readChrome(pair.studio, chromePairs.map(([, , selector]) => selector));
  chromePairs.forEach(([name], index) => {
    expect(studio[index], `${state}: ${name}`).toEqual(reference[index]);
  });
}

async function expectPixelsToMatch(pair: Pair, state: string): Promise<void> {
  // While a pan or zoom gesture lasts, Studio puts the canvas on its own layer,
  // and on Linux, text near it loses subpixel anti-aliasing. Compare the view after the gesture ends.
  await expect(pair.studio.locator(".canvas-world")).toHaveCSS("will-change", "auto");
  await settle(pair.reference, pair.studio);
  const [reference, studio] = await Promise.all([pair.reference.screenshot(), pair.studio.screenshot()]);
  const diff = await diffScreenshots(pair.studio, reference, studio, pixelThreshold);
  const slug = state.replace(/\W+/g, "-");
  await base.info().attach(`${slug}-reference.png`, { body: reference, contentType: "image/png" });
  await base.info().attach(`${slug}-studio.png`, { body: studio, contentType: "image/png" });
  await base.info().attach(`${slug}-diff.png`, { body: diff.diffPng, contentType: "image/png" });
  base.info().annotations.push({
    type: "pixel diff",
    description: `${state}: ${diff.mismatched} of ${diff.total} pixels above ${pixelThreshold}; largest channel difference ${diff.maxDelta}`,
  });
  expect(diff.mismatched, `${state}: pixels above the threshold`).toBeLessThanOrEqual(allowedMismatches);
}

async function expectStateToMatch(pair: Pair, state: string): Promise<void> {
  // Screens that a page choice shows again load before they are compared.
  const shown = await pair.reference.locator("#world .frame").count();
  await expect(pair.studio.locator("[data-ad-screen]")).toHaveCount(shown);
  await expect(pair.studio.locator("figure[aria-busy]")).toHaveCount(0);
  await expectChromeToMatch(pair, state);
  await expectPixelsToMatch(pair, state);
}

test("matches the prototype after the first Fit on the first page", async ({ pair }) => {
  await expect(pair.studio.getByRole("button", { name: "Booking, 2 screens" })).toHaveAttribute("aria-current", "page");
  await expectStateToMatch(pair, "first fit");
});

test("matches the prototype when a page is chosen, a screen is focused, and the panel closes", async ({ pair }) => {
  await pair.reference.locator('.folder-row[data-category="confirmation"]').click();
  await pair.studio.getByRole("button", { name: "Confirmation, 1 screen" }).click();
  await expectStateToMatch(pair, "confirmation page");

  // Focusing a screen on another page also chooses that page.
  await pair.reference.locator('.screen-row[data-focus="foundations"]').click();
  await pair.studio.getByRole("button", { name: "Foundations", exact: true }).click();
  await expectStateToMatch(pair, "foundations focused");

  await pair.reference.locator("#panel-toggle").click();
  await pair.studio.getByRole("button", { name: "Collapse pages panel" }).click();
  await expectStateToMatch(pair, "panel collapsed");

  await pair.reference.locator("#fit").click();
  await pair.studio.getByRole("button", { name: "Fit" }).click();
  await expectStateToMatch(pair, "fit with the panel collapsed");
});

test("matches the prototype after zoom, pan, and hover", async ({ pair }) => {
  for (const page of [pair.reference, pair.studio]) {
    // Stay at or below the fitted zoom. Magnified, the prototype's iframe text
    // anti-aliases one glyph differently from Studio's DOM text.
    await page.getByRole("button", { name: "Zoom out" }).click();
    await page.getByRole("button", { name: "Zoom in" }).click();
    await page.getByRole("button", { name: "Zoom out" }).click();
    await page.mouse.move(900, 1100);
    await page.mouse.down();
    await page.mouse.move(760, 1000, { steps: 6 });
    await page.mouse.up();
    await page.mouse.move(700, 900);
    await page.mouse.wheel(40, -30);
  }
  await expectStateToMatch(pair, "zoomed and panned");

  await pair.reference.locator(referencePageRows).nth(2).hover();
  await pair.studio.locator(".folder-row").nth(2).hover();
  await expectStateToMatch(pair, "page row hovered");

  for (const page of [pair.reference, pair.studio]) await page.getByRole("button", { name: "Zoom in" }).hover();
  await expectStateToMatch(pair, "zoom button hovered");
});

test("styles the empty-page message like the prototype, with page wording", async ({ pair, context }) => {
  // The prototype shows its empty message for any page without screens, named in the URL.
  const reference = await context.newPage();
  await openReference(reference, "drafts");
  await expect(reference.locator("#empty")).toBeVisible();

  const folder = await createDesignFolder(await comparisonDesignFiles(), ["screens/drafts"]);
  const running = await startStudio(folder.designDir);
  try {
    await pair.studio.goto(running.url);
    await pair.studio.getByRole("button", { name: "Drafts, 0 screens" }).click();
    const message = pair.studio.getByRole("status");
    // The prototype says "category"; the glossary names these folders pages.
    await expect(message).toHaveText("No screens on this page.Add an HTML file to this folder to see it here.");
    await expect(reference.locator("#empty")).toHaveText("No screens in this category.Add an HTML file to this folder to see it here.");

    const [referenceFacts, studioFacts] = await Promise.all([
      readChrome(reference, ["#empty", "#empty b"]),
      readChrome(pair.studio, [".canvas-message", ".canvas-message b"]),
    ]);
    // Text and width differ with the wording; the style and the vertical position do not.
    const withoutWording = (facts: ElementFacts[][]) =>
      facts.map((list) => list.map(({ box, style }) => ({ top: box[1], height: box[3], style })));
    expect(withoutWording(studioFacts)).toEqual(withoutWording(referenceFacts));
  } finally {
    await running.stop();
    await folder.dispose();
  }
});

test("places the first page automatically at the prototype's spacing", async ({ pair }) => {
  // Automatic placement follows the folder rules alone: 40 from the origin,
  // 90 between screens. The fixture has no registry file, so no historical
  // coordinate is read.
  const placed = await pair.studio.locator(".canvas-world").evaluate((world) => {
    const origin = world.getBoundingClientRect();
    const slot = world.querySelector<HTMLElement>(".screen-slot")!;
    const scale = slot.getBoundingClientRect().width / slot.offsetWidth;
    return Array.from(world.querySelectorAll<HTMLElement>(".frame-head span:first-child"), (element) => {
      const box = element.closest(".screen-slot")!.getBoundingClientRect();
      return [element.textContent, Math.round((box.x - origin.x) / scale), Math.round((box.y - origin.y) / scale)];
    });
  });
  expect(placed).toEqual([
    ["Choose a space", 40, 70],
    ["Reserve a desk", 490, 70],
  ]);

  // These derived positions equal the prototype's historical manual coordinates
  // of the same frames, which is what makes the whole-window comparison above possible.
  const historical = await pair.reference.locator("#world .frame").evaluateAll((frames) =>
    frames.map((frame) => [(frame as HTMLElement).style.left, (frame as HTMLElement).style.top]),
  );
  expect(historical).toEqual([
    ["40px", "70px"],
    ["490px", "70px"],
  ]);
});
