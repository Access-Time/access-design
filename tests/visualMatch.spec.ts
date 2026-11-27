import { expect, test as base, type Page } from "@playwright/test";
import { createDesignFolder, snapshotTree, type DisposableDesignFolder } from "./support/designFolder.js";
import { startViewer, type RunningViewer } from "./support/viewerProcess.js";
import {
  comparisonDesignFiles,
  diffScreenshots,
  referenceAvailable,
  referenceChecksums,
  referencePageUrl,
} from "./support/visualReference.js";

/**
 * Compares the viewer with the frozen, approved prototype. Both render the same
 * Common Ground sample: the prototype from its embedded copy, the viewer from
 * the HTML-only comparison fixture. Viewport, device pixel ratio, fonts, and
 * panel state match; each step performs the same action in both pages.
 *
 * Each state is compared twice:
 * - Chrome geometry and computed styles must be equal for every viewer element
 *   that has a prototype counterpart. This catches small colour and size
 *   changes that a pixel threshold would allow.
 * - Whole-window screenshots must match within a small per-channel threshold.
 *   The threshold absorbs anti-aliasing at frame edges, and one known renderer
 *   difference (see docs/canvas.md): below its content, a screen shows its
 *   body background (#fafbf8) where the prototype shows white.
 */
base.skip(!referenceAvailable, "The frozen prototype reference is not present. Set ACCESS_DESIGN_REFERENCE_DIR.");
base.use({ viewport: { width: 1358, height: 1318 }, deviceScaleFactor: 2 });

/** Largest per-channel difference (0–255) that still counts as a match. */
const pixelThreshold = 16;
/** Pixels allowed above the threshold in a 2716 × 2636 screenshot. */
const allowedMismatches = 20;

interface Pair {
  reference: Page;
  viewer: Page;
  folder: DisposableDesignFolder;
  running: RunningViewer;
  initialTree: Record<string, string>;
}

const test = base.extend<{ pair: Pair }>({
  pair: async ({ page, context }, use) => {
    const before = await referenceChecksums();
    expect(before.actual, "The reference must be the frozen snapshot").toEqual(before.expected);

    const folder = await createDesignFolder(await comparisonDesignFiles());
    const initialTree = await snapshotTree(folder.designDir);
    const running = await startViewer(folder.designDir);
    const reference = await context.newPage();
    try {
      await reference.goto(referencePageUrl());
      await page.goto(running.url);
      await expect(page.locator("[data-ad-screen]")).toHaveCount(4);
      await settle(reference, page);
      await use({ reference, viewer: page, folder, running, initialTree });
      expect(await snapshotTree(folder.designDir)).toEqual(initialTree);
    } finally {
      await running.stop();
      await folder.dispose();
      const after = await referenceChecksums();
      expect(after.actual, "The reference must stay unchanged").toEqual(after.expected);
    }
  },
});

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
 * Prototype selectors and the viewer elements that must look the same. The
 * world layer's own transform is not compared: the prototype keeps historical
 * coordinates when a page is chosen, while the viewer places the shown screens
 * from the origin again. Fit and focus then give the same on-screen result,
 * which the frame boxes below check.
 */
const chromePairs: [name: string, reference: string, viewer: string][] = [
  ["surface", "#surface", ".surface"],
  ["canvas", "#canvas", "main.canvas"],
  ["panel", "#page-panel", 'aside[aria-label="Page navigation"]'],
  ["panel heading", ".panel-heading", ".panel-heading"],
  ["panel toggle", "#panel-toggle", ".panel-heading button"],
  ["panel toggle icon", "#panel-toggle svg", ".panel-heading button svg"],
  ["panel title", ".panel-heading strong", ".panel-heading strong"],
  ["page list", "#page-list", "nav.page-list"],
  ["page rows", ".folder-row", ".folder-row"],
  ["page row icons", ".folder-row .folder-icon", ".folder-row .folder-icon"],
  ["page row icon shapes", ".folder-row svg", ".folder-row svg"],
  ["page row names", ".folder-row .row-name", ".folder-row .row-name"],
  ["page counts", ".folder-row .count", ".folder-row .count"],
  ["screen rows", ".screen-row", ".screen-row"],
  ["screen row icons", ".screen-row .folder-icon", ".screen-row .folder-icon"],
  ["screen row icon shapes", ".screen-row svg", ".screen-row svg"],
  ["screen row names", ".screen-row .row-name", ".screen-row .row-name"],
  ["toolbar", ".toolbar", '[role="toolbar"]'],
  ["toolbar buttons", ".toolbar button", ".toolbar button"],
  ["toolbar icons", ".toolbar svg", ".toolbar svg"],
  ["zoom label", "#zoom-label", ".zoom-label"],
  ["toolbar separator", ".toolbar .separator", ".toolbar .separator"],
  ["page labels", ".category-label", ".page-group-label"],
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

/** Removes the one deliberate style difference, which the sample cannot show. */
function comparable(name: string, facts: ElementFacts[]): ElementFacts[] {
  if (name !== "page labels") return facts;
  // The viewer keeps nested page titles on one line (docs/canvas.md). The sample has no nested pages.
  return facts.map((fact) => ({ ...fact, style: { ...fact.style, whiteSpace: "" } }));
}

async function expectChromeToMatch(pair: Pair, state: string): Promise<void> {
  const reference = await readChrome(pair.reference, chromePairs.map(([, selector]) => selector));
  const viewer = await readChrome(pair.viewer, chromePairs.map(([, , selector]) => selector));
  chromePairs.forEach(([name], index) => {
    expect(comparable(name, viewer[index]!), `${state}: ${name}`).toEqual(comparable(name, reference[index]!));
  });
}

async function expectPixelsToMatch(pair: Pair, state: string): Promise<void> {
  await settle(pair.reference, pair.viewer);
  const [reference, viewer] = await Promise.all([pair.reference.screenshot(), pair.viewer.screenshot()]);
  const diff = await diffScreenshots(pair.viewer, reference, viewer, pixelThreshold);
  const slug = state.replace(/\W+/g, "-");
  await base.info().attach(`${slug}-reference.png`, { body: reference, contentType: "image/png" });
  await base.info().attach(`${slug}-viewer.png`, { body: viewer, contentType: "image/png" });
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
  await expect(pair.viewer.locator("[data-ad-screen]")).toHaveCount(shown);
  await expect(pair.viewer.locator("figure[aria-busy]")).toHaveCount(0);
  await expectChromeToMatch(pair, state);
  await expectPixelsToMatch(pair, state);
}

test("matches the prototype after the first Fit on All pages", async ({ pair }) => {
  await expect(pair.viewer.locator(".zoom-label")).toHaveText("47%");
  await expectStateToMatch(pair, "first fit");
});

test("matches the prototype when a page is chosen, a screen is focused, and the panel closes", async ({ pair }) => {
  await pair.reference.locator('.folder-row[data-category="booking"]').click();
  await pair.viewer.getByRole("button", { name: "Booking, 2 screens" }).click();
  await expectStateToMatch(pair, "booking page");

  // Focusing a screen on another page also chooses that page.
  await pair.reference.locator('.screen-row[data-focus="foundations"]').click();
  await pair.viewer.getByRole("button", { name: "Foundations", exact: true }).click();
  await expectStateToMatch(pair, "foundations focused");

  await pair.reference.locator("#panel-toggle").click();
  await pair.viewer.getByRole("button", { name: "Collapse pages panel" }).click();
  await expectStateToMatch(pair, "panel collapsed");

  await pair.reference.locator("#fit").click();
  await pair.viewer.getByRole("button", { name: "Fit" }).click();
  await expectStateToMatch(pair, "fit with the panel collapsed");
});

test("matches the prototype after zoom, pan, and hover", async ({ pair }) => {
  for (const page of [pair.reference, pair.viewer]) {
    await page.getByRole("button", { name: "Zoom in" }).click();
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

  for (const page of [pair.reference, pair.viewer]) await page.locator(".folder-row").nth(2).hover();
  await expectStateToMatch(pair, "page row hovered");

  for (const page of [pair.reference, pair.viewer]) await page.getByRole("button", { name: "Zoom in" }).hover();
  await expectStateToMatch(pair, "zoom button hovered");
});

test("styles the empty-page message like the prototype, with page wording", async ({ pair, context }) => {
  // The prototype shows its empty message for any page without screens, named in the URL.
  const reference = await context.newPage();
  await reference.goto(`${referencePageUrl()}?page=drafts`);
  await expect(reference.locator("#empty")).toBeVisible();

  const folder = await createDesignFolder(await comparisonDesignFiles(), ["screens/drafts"]);
  const running = await startViewer(folder.designDir);
  try {
    await pair.viewer.goto(running.url);
    await pair.viewer.getByRole("button", { name: "Drafts, 0 screens" }).click();
    const message = pair.viewer.getByRole("status");
    // The prototype says "category"; the glossary names these folders pages.
    await expect(message).toHaveText("No screens on this page.Add an HTML file to this folder to see it here.");
    await expect(reference.locator("#empty")).toHaveText("No screens in this category.Add an HTML file to this folder to see it here.");

    const [referenceFacts, viewerFacts] = await Promise.all([
      readChrome(reference, ["#empty", "#empty b"]),
      readChrome(pair.viewer, [".canvas-message", ".canvas-message b"]),
    ]);
    // Text and width differ with the wording; the style and the vertical position do not.
    const withoutWording = (facts: ElementFacts[][]) =>
      facts.map((list) => list.map(({ box, style }) => ({ top: box[1], height: box[3], style })));
    expect(withoutWording(viewerFacts)).toEqual(withoutWording(referenceFacts));
  } finally {
    await running.stop();
    await folder.dispose();
  }
});

test("places the fixture automatically at the prototype's spacing", async ({ pair }) => {
  // Automatic placement follows the folder rules alone: groups in page order,
  // 40 from the origin, 90 between screens, the page label 38 above them.
  // The fixture has no workspace file, so no historical coordinate is read.
  const placed = await pair.viewer.locator(".canvas-world").evaluate((world) => {
    const origin = world.getBoundingClientRect();
    const slot = world.querySelector<HTMLElement>(".screen-slot")!;
    const scale = slot.getBoundingClientRect().width / slot.offsetWidth;
    return Array.from(world.querySelectorAll<HTMLElement>(".page-group-label, .frame-head span:first-child"), (element) => {
      const box = (element.closest(".screen-slot") ?? element).getBoundingClientRect();
      return [element.textContent, Math.round((box.x - origin.x) / scale), Math.round((box.y - origin.y) / scale)];
    });
  });
  expect(placed).toEqual([
    ["Booking", 40, 32],
    ["Choose a space", 40, 70],
    ["Reserve a desk", 490, 70],
    ["Confirmation", 940, 32],
    ["You're booked", 940, 70],
    ["Library", 1390, 32],
    ["Foundations", 1390, 70],
  ]);

  // These derived positions equal the prototype's historical manual coordinates,
  // which is what makes the whole-window comparison above possible.
  const historical = await pair.reference.locator("#world .frame").evaluateAll((frames) =>
    frames.map((frame) => [(frame as HTMLElement).style.left, (frame as HTMLElement).style.top]),
  );
  expect(historical).toEqual([
    ["40px", "70px"],
    ["490px", "70px"],
    ["940px", "70px"],
    ["1390px", "70px"],
  ]);
});
