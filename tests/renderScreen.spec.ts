import { expect, test as base, type Locator, type Page } from "@playwright/test";
import { createDesignFolder, snapshotTree, type DisposableDesignFolder } from "./support/designFolder.js";
import {
  sampleColors,
  sampleDesignFiles,
  sampleScreenPath,
  sampleScreenSize,
  sampleScreenTitle,
} from "./support/sampleScreen.js";
import { startStudio, type RunningStudio } from "./support/studioProcess.js";

interface SampleStudio {
  folder: DisposableDesignFolder;
  studio: RunningStudio;
  /** Responses with an error status, recorded from the first navigation. */
  failedResponses: string[];
  /** Every requested URL, recorded from the first navigation. */
  requests: string[];
  /** The rendered root of the sample screen, after its fonts and images load. */
  screen: Locator;
  /** File hashes taken before Studio started. */
  initialTree: Record<string, string>;
}

// Large enough that Fit shows the single sample screen at 100%, so on-screen
// boxes equal layout sizes.
base.use({ viewport: { width: 1600, height: 1200 } });

const test = base.extend<{ sample: SampleStudio }>({
  sample: async ({ page }, use) => {
    const folder = await createDesignFolder(await sampleDesignFiles());
    const initialTree = await snapshotTree(folder.designDir);
    const studio = await startStudio(folder.designDir);
    const failedResponses: string[] = [];
    const requests: string[] = [];
    page.on("request", (request) => requests.push(request.url()));
    page.on("response", (response) => {
      if (response.status() >= 400) failedResponses.push(`${response.status()} ${response.url()}`);
    });
    await page.goto(studio.url);
    const screen = screenRoot(page);
    await expect(screen.getByRole("heading", { name: "Find your rhythm" })).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    try {
      await use({ folder, studio, failedResponses, requests, screen, initialTree });
    } finally {
      await studio.stop();
      await folder.dispose();
    }
  },
});

function screenRoot(page: Page): Locator {
  return page.getByRole("figure", { name: sampleScreenTitle, exact: true }).locator("[data-ad-screen]");
}

/** Probes compared between Studio and the same file opened directly in the browser. */
const probeSelectors = ["header", "h1", ".lede", "img.mark", "figure", "figcaption", "button.primary", 'input[type="text"]'];
const probeProperties = [
  "fontFamily",
  "fontSize",
  "fontWeight",
  "lineHeight",
  "color",
  "backgroundColor",
  "backgroundImage",
  "marginTop",
  "marginLeft",
  "paddingTop",
  "paddingLeft",
  "outlineColor",
  "outlineWidth",
  "boxSizing",
] as const;

interface Probe {
  selector: string;
  box: { x: number; y: number; width: number; height: number };
  style: Record<string, string>;
}

/** Reads element boxes relative to `rootSelector` and selected computed styles. */
function readProbes(page: Page, rootSelector: string): Promise<Probe[]> {
  return page.evaluate(
    ({ rootSelector, selectors, properties }) => {
      const root = document.querySelector(rootSelector);
      if (!root) throw new Error(`Missing ${rootSelector}`);
      const origin = root.getBoundingClientRect();
      const round = (value: number): number => Math.round(value * 2) / 2;
      return selectors.map((selector) => {
        const element = root.querySelector(selector);
        if (!element) throw new Error(`Missing ${selector}`);
        const rect = element.getBoundingClientRect();
        const computed = getComputedStyle(element);
        const style: Record<string, string> = {};
        for (const property of properties) {
          // Resource URLs differ only by origin-relative form; compare the path.
          style[property] = String(computed[property as keyof CSSStyleDeclaration]).replace(/https?:\/\/[^/]+/g, "");
        }
        return {
          selector,
          box: {
            x: round(rect.x - origin.x),
            y: round(rect.y - origin.y),
            width: round(rect.width),
            height: round(rect.height),
          },
          style,
        };
      });
    },
    { rootSelector, selectors: probeSelectors, properties: [...probeProperties] },
  );
}

test("renders a screen with its title, declared size, linked CSS, local image, and local font", async ({ page, sample }) => {
  const { screen } = sample;

  const box = await screen.boundingBox();
  expect(box?.width).toBe(sampleScreenSize.width);
  expect(box?.height).toBe(sampleScreenSize.height);

  const heading = screen.getByRole("heading", { name: "Find your rhythm" });
  await expect(heading).toHaveCSS("color", sampleColors.text);
  await expect(heading).toHaveCSS("font-family", /"?Fixture Script"?, serif/);
  expect(await page.evaluate(() => document.fonts.check('30px "Fixture Script"'))).toBe(true);
  const fixtureFontStatus = await page.evaluate(() =>
    [...document.fonts].filter((face) => face.family.replace(/"/g, "") === "Fixture Script").map((face) => face.status),
  );
  expect(fixtureFontStatus).toEqual(["loaded"]);

  await expect(screen.getByRole("button", { name: "Choose this space" })).toHaveCSS("background-color", sampleColors.accent);

  const image = screen.getByRole("img", { name: "Common Ground mark" });
  await expect.poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBe(30);
  await expect(screen.locator("main")).toHaveCSS("background-image", /\/design\/images\/mark\.svg/);

  expect(sample.failedResponses).toEqual([]);
});

test("ignores registry files when naming and sizing screens", async ({ page, sample }) => {
  await expect(page.getByRole("figure", { name: "Registry name" })).toHaveCount(0);
  const box = await sample.screen.boundingBox();
  expect(box?.width).not.toBe(999);
  expect(sample.requests.some((url) => url.includes("registry.json"))).toBe(false);
});

test("renders the screen like the same file opened directly in the browser", async ({ page, context, sample }) => {
  const studioProbes = await readProbes(page, "[data-ad-screen]");

  const standalone = await context.newPage();
  await standalone.setViewportSize(sampleScreenSize);
  await standalone.goto(new URL(`design/${sampleScreenPath}`, sample.studio.url).href);
  await standalone.evaluate(() => document.fonts.ready);
  await expect.poll(() => standalone.locator("img.mark").evaluate((img: HTMLImageElement) => img.complete)).toBe(true);
  const standaloneProbes = await readProbes(standalone, "html");

  expect(studioProbes).toEqual(standaloneProbes);
});

test("keeps screen styles out of the Studio interface", async ({ page, sample }) => {
  const label = page.getByRole("figure", { name: sampleScreenTitle, exact: true }).locator("figcaption span").first();
  await expect(label).toHaveText(sampleScreenTitle);
  const labelStyle = await label.evaluate((element) => {
    const style = getComputedStyle(element);
    return { fontFamily: style.fontFamily, color: style.color, outlineColor: style.outlineColor };
  });
  expect(labelStyle.fontFamily).not.toContain("Fixture Script");
  expect(labelStyle.color).not.toBe(sampleColors.text);
  expect(labelStyle.outlineColor).not.toBe(sampleColors.leak);

  const studioBackground = await page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(studioBackground).not.toBe(sampleColors.background);
  expect(sample.failedResponses).toEqual([]);
});

test("browser hit testing reaches internal headings and buttons, not a wrapper", async ({ page, sample }) => {
  const targets = [
    { locator: sample.screen.getByRole("heading", { name: "Find your rhythm" }), tag: "H1", text: "Find your rhythm" },
    { locator: sample.screen.getByRole("button", { name: "Choose this space" }), tag: "BUTTON", text: "Choose this space" },
  ];
  for (const target of targets) {
    const box = await target.locator.boundingBox();
    if (!box) throw new Error(`No box for ${target.text}`);
    const hit = await page.evaluate(
      ({ x, y }) => {
        const element = document.elementFromPoint(x, y);
        return {
          tag: element?.tagName,
          text: element?.textContent?.trim(),
          insideScreen: Boolean(element?.closest("[data-ad-screen]")) && !element?.matches("[data-ad-screen]"),
        };
      },
      { x: box.x + box.width / 2, y: box.y + box.height / 2 },
    );
    expect(hit).toEqual({ tag: target.tag, text: target.text, insideScreen: true });
  }
});

test("keeps authored interactions inert while elements stay targetable", async ({ page, sample }) => {
  const { screen } = sample;
  const studioUrl = page.url();

  // Playwright clicks only after confirming the element itself receives the pointer event.
  // A click that starts a navigation waits until the navigation starts.
  await screen.getByRole("link", { name: "See elsewhere" }).click();
  await screen.getByRole("button", { name: "Choose this space" }).click();
  await screen.getByRole("button", { name: "Inline handler" }).click();
  await screen.getByRole("checkbox", { name: "Agree" }).click();
  const note = screen.locator('input[name="note"]');
  const releasedKeys = await page.evaluateHandle(() => {
    const keys: string[] = [];
    window.addEventListener("keyup", (event) => keys.push(event.key), { capture: true });
    return keys;
  });
  await note.click();
  await page.keyboard.type("changed");
  // A key is released after its typed text would go into a field.
  await expect.poll(() => releasedKeys.evaluate((keys) => keys.join(""))).toBe("changed");

  expect(page.url()).toBe(studioUrl);
  await expect(screen.getByRole("checkbox", { name: "Agree" })).not.toBeChecked();
  await expect(note).toHaveValue("Keep");
  expect(await page.evaluate(() => Reflect.get(window, "__screenScriptRan"))).toBeUndefined();
  expect(await page.evaluate(() => Reflect.get(window, "__inlineHandlerRan"))).toBeUndefined();
  expect(sample.requests.filter((url) => /elsewhere|submitted/.test(url))).toEqual([]);
});

test("leaves design-folder bytes unchanged while viewing", async ({ page, sample }) => {
  await sample.screen.getByRole("button", { name: "Choose this space" }).click();
  await page.reload();
  await expect(sample.screen.getByRole("heading", { name: "Find your rhythm" })).toBeVisible();
  expect(await snapshotTree(sample.folder.designDir)).toEqual(sample.initialTree);
  expect(sample.initialTree).toHaveProperty(["registry.json"]);
});
