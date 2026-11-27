import { rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test as base } from "@playwright/test";
import { createDesignFolder, type DesignFiles } from "./support/designFolder.js";
import {
  frameSize,
  heightTag,
  screenDiagnostics,
  screenElement,
  screenFigure,
  screenHtml,
  widthTag,
} from "./support/screenSources.js";
import { startViewer, type RunningViewer } from "./support/viewerProcess.js";

interface OpenedDesign {
  viewer: RunningViewer;
  /** Writes one file below the design folder, as an editor save would. */
  writeFile(relativePath: string, contents: string): Promise<void>;
  removeFile(relativePath: string): Promise<void>;
}

/** Opens the viewer on a disposable design folder that holds `files`. */
type OpenDesign = (files: DesignFiles) => Promise<OpenedDesign>;

const test = base.extend<{ openDesign: OpenDesign }>({
  openDesign: async ({ page }, use) => {
    const cleanups: (() => Promise<unknown>)[] = [];
    try {
      await use(async (files) => {
        const folder = await createDesignFolder(files);
        cleanups.push(() => folder.dispose());
        const viewer = await startViewer(folder.designDir);
        cleanups.push(() => viewer.stop());
        await page.goto(viewer.url);
        return {
          viewer,
          writeFile: (relativePath, contents) => writeFile(path.join(folder.designDir, relativePath), contents),
          removeFile: (relativePath) => rm(path.join(folder.designDir, relativePath)),
        };
      });
    } finally {
      for (const cleanup of cleanups.reverse()) await cleanup();
    }
  },
});

// Large enough that Fit shows one or two small screens at 100%, so tests that
// compare on-screen boxes read layout sizes.
test.use({ viewport: { width: 1600, height: 1200 } });

test("names screens from the document title, then from the filename", async ({ page, openDesign }) => {
  await openDesign({
    "screens/titled.html": screenHtml({ title: "  Choose a space ·\n Mobile " }),
    "screens/booking/choose-a_space.html": screenHtml(),
    "screens/blank-title.html": screenHtml({ title: "   " }),
  });

  await expect(screenFigure(page, "Choose a space · Mobile")).toBeVisible();
  await expect(screenFigure(page, "Choose a space")).toBeVisible();
  await expect(screenFigure(page, "Blank title")).toBeVisible();
});

test("uses the 1920 by 1080 fallback when neither metadata nor CSS gives a size", async ({ page, openDesign }) => {
  await openDesign({
    "screens/plain.html": screenHtml({
      title: "Plain",
      body: `<div style="width: 3000px; height: 2500px">Content larger than the fallback</div>`,
    }),
  });

  expect(await frameSize(page, "Plain")).toEqual({ width: 1920, height: 1080 });
});

test("takes each missing dimension from definite CSS lengths on the root or body", async ({ page, openDesign }) => {
  await openDesign({
    "screens/body.html": screenHtml({ title: "Body sized", css: "body { width: 390px; height: 844px; margin: 0; }" }),
    "screens/root.html": screenHtml({
      title: "Root sized",
      // The root element wins over the body on the same axis.
      css: ":root { width: 1280px; } html { height: 50rem; } body { width: 390px; height: 844px; }",
    }),
    "screens/inline.html": screenHtml({ title: "Inline sized", htmlAttributes: 'style="width: 600px; height: 400px"' }),
  });

  expect(await frameSize(page, "Body sized")).toEqual({ width: 390, height: 844 });
  expect(await frameSize(page, "Root sized")).toEqual({ width: 1280, height: 800 });
  expect(await frameSize(page, "Inline sized")).toEqual({ width: 600, height: 400 });
});

test("resolves each axis independently from metadata, then CSS, then the fallback", async ({ page, openDesign }) => {
  await openDesign({
    "screens/metadata-and-css.html": screenHtml({
      title: "Metadata width, CSS height",
      meta: [widthTag("390")],
      css: "body { width: 1200px; height: 844px; margin: 0; }",
    }),
    "screens/css-and-fallback.html": screenHtml({
      title: "CSS width, fallback height",
      css: "body { width: 768px; margin: 0; }",
    }),
    "screens/metadata-and-fallback.html": screenHtml({
      title: "Fallback width, metadata height",
      meta: [heightTag("700")],
    }),
  });

  expect(await frameSize(page, "Metadata width, CSS height")).toEqual({ width: 390, height: 844 });
  expect(await frameSize(page, "CSS width, fallback height")).toEqual({ width: 768, height: 1080 });
  expect(await frameSize(page, "Fallback width, metadata height")).toEqual({ width: 1920, height: 700 });
});

test("ignores intrinsic, percentage, and frame-relative CSS sizes", async ({ page, openDesign }) => {
  await openDesign({
    "screens/intrinsic.html": screenHtml({
      title: "Intrinsic",
      css: "html { width: fit-content; height: auto; } body { width: max-content; height: min-content; }",
      body: `<div style="width: 500px; height: 300px"></div>`,
    }),
    "screens/percent.html": screenHtml({
      title: "Percent",
      css: "html, body { width: 100%; height: 100%; } body { width: calc(50% + 10px); }",
    }),
    "screens/zero.html": screenHtml({ title: "Zero", css: "body { width: 0; height: 0px; }" }),
  });

  expect(await frameSize(page, "Intrinsic")).toEqual({ width: 1920, height: 1080 });
  expect(await frameSize(page, "Percent")).toEqual({ width: 1920, height: 1080 });
  expect(await frameSize(page, "Zero")).toEqual({ width: 1920, height: 1080 });
});

test("keeps fractional metadata and CSS sizes", async ({ page, openDesign }) => {
  await openDesign({
    "screens/fractional-metadata.html": screenHtml({
      title: "Fractional metadata",
      meta: [widthTag(" 390.5 "), heightTag("843.25")],
    }),
    "screens/fractional-css.html": screenHtml({
      title: "Fractional CSS",
      css: "body { width: 360.25px; height: calc(700px + 0.5px); margin: 0; }",
    }),
  });

  expect(await frameSize(page, "Fractional metadata")).toEqual({ width: 390.5, height: 843.25 });
  expect(await frameSize(page, "Fractional CSS")).toEqual({ width: 360.25, height: 700.5 });
});

test.describe("with a fractional device pixel ratio and a scaled canvas", () => {
  test.use({ deviceScaleFactor: 1.5 });

  test("resolves the same sizes regardless of zoom", async ({ page, openDesign }) => {
    await openDesign({
      "screens/css.html": screenHtml({ title: "CSS sized", css: "body { width: 390.5px; height: 844px; margin: 0; }" }),
      "screens/metadata.html": screenHtml({ title: "Metadata sized", meta: [widthTag("1440"), heightTag("900.25")] }),
    });

    expect(await page.evaluate(() => window.devicePixelRatio)).toBe(1.5);
    // Fit shows both screens below 100%. The frames keep their resolved sizes.
    expect(await frameSize(page, "CSS sized")).toEqual({ width: 390.5, height: 844 });
    expect(await frameSize(page, "Metadata sized")).toEqual({ width: 1440, height: 900.25 });
    const fitted = await screenElement(page, "CSS sized").boundingBox();
    const zoom = fitted!.width / 390.5;
    expect(zoom).toBeLessThan(1);
    expect(fitted!.height).toBeCloseTo(844 * zoom, 1);

    // Zooming in magnifies the same layout.
    await page.getByRole("button", { name: "Zoom in" }).click();
    expect(await frameSize(page, "CSS sized")).toEqual({ width: 390.5, height: 844 });
    expect(await frameSize(page, "Metadata sized")).toEqual({ width: 1440, height: 900.25 });
    const zoomed = await screenElement(page, "CSS sized").boundingBox();
    expect(zoomed!.width).toBeCloseTo(390.5 * zoom * 1.2, 1);
    expect(zoomed!.height).toBeCloseTo(844 * zoom * 1.2, 1);
  });
});

test("accepts metadata names in any case and values with surrounding whitespace", async ({ page, openDesign }) => {
  await openDesign({
    "screens/case.html": screenHtml({
      title: "Upper case names",
      meta: ['<meta name="ACCESS-DESIGN-WIDTH" content="\t412 ">', '<meta name="Access-Design-Height" content="915">'],
    }),
  });

  expect(await frameSize(page, "Upper case names")).toEqual({ width: 412, height: 915 });
  await expect(screenDiagnostics(page, "Upper case names")).toHaveCount(0);
});

test("reports invalid and duplicate metadata and sizes from CSS or the fallback on first load", async ({ page, openDesign }) => {
  await openDesign({
    "screens/mixed-errors.html": screenHtml({
      title: "Mixed errors",
      meta: [widthTag("390px"), heightTag("844"), '<meta name="access-design-height" content="844">'],
      css: "body { width: 500px; margin: 0; }",
    }),
  });

  // The invalid width and the duplicate heights are not used, even though the heights agree.
  expect(await frameSize(page, "Mixed errors")).toEqual({ width: 500, height: 1080 });
  await expect(screenDiagnostics(page, "Mixed errors")).toHaveText([
    'access-design-width has the value "390px". Use a positive number of CSS pixels without units, such as "1920".',
    "access-design-height is declared 2 times. Keep exactly one access-design-height tag.",
  ]);
});

test("rejects empty, zero, negative, unit, exponent, and nonfinite values", async ({ page, openDesign }) => {
  const invalidValues = ["", "0", "0.0", "-390", "+390", "390.", "1e3", "Infinity", "NaN", "calc(390px)", "390 844"];
  const files: DesignFiles = {
    "screens/no-content.html": screenHtml({ title: "No content", meta: ['<meta name="access-design-width">'] }),
  };
  invalidValues.forEach((value, index) => {
    files[`screens/invalid-${index}.html`] = screenHtml({ title: `Invalid ${index}`, meta: [widthTag(value)] });
  });
  await openDesign(files);

  for (const [index, value] of invalidValues.entries()) {
    expect(await frameSize(page, `Invalid ${index}`), `value ${JSON.stringify(value)}`).toEqual({ width: 1920, height: 1080 });
    await expect(screenDiagnostics(page, `Invalid ${index}`)).toHaveText([
      `access-design-width has the value ${JSON.stringify(value)}. Use a positive number of CSS pixels without units, such as "1920".`,
    ]);
  }
  expect(await frameSize(page, "No content")).toEqual({ width: 1920, height: 1080 });
  await expect(screenDiagnostics(page, "No content")).toHaveText([
    'access-design-width has no content attribute. Use a positive number of CSS pixels without units, such as "1920".',
  ]);
});

test("keeps frame bounds separate from content CSS without stretching or growing", async ({ page, openDesign }) => {
  await openDesign({
    "screens/small-body.html": screenHtml({
      title: "Small body",
      meta: [widthTag("390"), heightTag("844")],
      css: "body { width: 300px; height: 200px; margin: 0; } .box { height: 100%; }",
      body: `<div class="box">Small</div>`,
    }),
    "screens/padded.html": screenHtml({
      title: "Padded body",
      // Content-box sizing: padding and the default margin do not change the frame.
      css: "body { width: 390px; height: 844px; padding: 20px; }",
      body: `<div class="tall" style="height: 2000px">Tall</div>`,
    }),
  });

  expect(await frameSize(page, "Small body")).toEqual({ width: 390, height: 844 });
  const small = screenElement(page, "Small body").getByText("Small", { exact: true });
  expect(await small.evaluate((element: HTMLElement) => [element.offsetWidth, element.offsetHeight])).toEqual([300, 200]);

  expect(await frameSize(page, "Padded body")).toEqual({ width: 390, height: 844 });
  const tall = screenElement(page, "Padded body").getByText("Tall", { exact: true });
  const offsets = await tall.evaluate((element) => {
    const frame = element.closest("[data-ad-screen]")!.getBoundingClientRect();
    const box = element.getBoundingClientRect();
    return { left: box.left - frame.left, top: box.top - frame.top, width: box.width };
  });
  // 8px default body margin plus 20px padding, at the authored content width.
  expect(offsets).toEqual({ left: 28, top: 28, width: 390 });

  // Content beyond the frame is clipped: hit testing below the frame does not reach it.
  const frame = await screenElement(page, "Padded body").boundingBox();
  if (!frame) throw new Error("No frame box");
  const below = await page.evaluate(
    ({ x, y }) => Boolean(document.elementFromPoint(x, y)?.closest("[data-ad-screen]")),
    { x: frame.x + 100, y: frame.y + frame.height + 4 },
  );
  expect(below).toBe(false);
});

test("places root and body margins inside the frame as a browser window does", async ({ page, context, openDesign }) => {
  const { viewer } = await openDesign({
    "screens/margins.html": screenHtml({
      title: "Margins",
      css: `html { position: relative; width: 400px; height: 300px; }
        body { margin: 12px 8px; }
        .pin { position: absolute; top: 0; left: 0; width: 10px; height: 10px; }`,
      body: `<div class="pin"></div><p class="text">Text</p>`,
    }),
  });
  expect(await frameSize(page, "Margins")).toEqual({ width: 400, height: 300 });

  const readBoxes = (root: Element | null): Record<string, number[]> => {
    if (!root) throw new Error("Missing root");
    const origin = root.getBoundingClientRect();
    const result: Record<string, number[]> = {};
    for (const selector of [".pin", ".text"]) {
      const box = root.querySelector(selector)!.getBoundingClientRect();
      result[selector] = [box.x - origin.x, box.y - origin.y, box.width, box.height];
    }
    return result;
  };
  const inViewer = await screenElement(page, "Margins").evaluate(readBoxes);

  const standalone = await context.newPage();
  await standalone.setViewportSize({ width: 400, height: 300 });
  await standalone.goto(new URL("design/screens/margins.html", viewer.url).href);
  const alone = await standalone.locator("html").evaluate(readBoxes);

  expect(inViewer).toEqual(alone);
});

test("keeps the last valid view while updated metadata is invalid, then applies the corrected file", async ({
  page,
  openDesign,
}) => {
  const screenPath = "screens/live.html";
  const version = (content: string, width: string): string =>
    screenHtml({ title: "Live", meta: [widthTag(width), heightTag("844")], body: `<h1>${content}</h1>` });
  const design = await openDesign({ [screenPath]: version("Version one", "390") });
  const screen = screenElement(page, "Live");
  await expect(screen.getByRole("heading", { name: "Version one" })).toBeVisible();
  expect(await frameSize(page, "Live")).toEqual({ width: 390, height: 844 });

  await design.writeFile(screenPath, version("Version two", "wide"));

  await expect(screenDiagnostics(page, "Live")).toHaveText([
    'access-design-width has the value "wide". Use a positive number of CSS pixels without units, such as "1920".',
    "Showing the last valid version of this screen.",
  ]);
  await expect(screen.getByRole("heading", { name: "Version one" })).toBeVisible();
  expect(await frameSize(page, "Live")).toEqual({ width: 390, height: 844 });

  await design.writeFile(screenPath, version("Version three", "412"));

  await expect(screen.getByRole("heading", { name: "Version three" })).toBeVisible();
  await expect(screenDiagnostics(page, "Live")).toHaveCount(0);
  expect(await frameSize(page, "Live")).toEqual({ width: 412, height: 844 });
});

test("applies CSS size changes without a reload", async ({ page, openDesign }) => {
  const design = await openDesign({
    "screens/styled.html": screenHtml({ title: "Styled" }).replace(
      "</head>",
      '<link rel="stylesheet" href="../size.css"></head>',
    ),
    "size.css": "body { width: 390px; height: 844px; }",
  });
  expect(await frameSize(page, "Styled")).toEqual({ width: 390, height: 844 });

  await design.writeFile("size.css", "body { width: 1440px; }");

  await expect.poll(() => frameSize(page, "Styled")).toEqual({ width: 1440, height: 1080 });
});

test("keeps the shown view when an update cannot be read", async ({ page, openDesign }) => {
  const design = await openDesign({
    "screens/saved.html": screenHtml({ title: "Saved", meta: [widthTag("390")], body: "<h1>Saved content</h1>" }),
  });
  const screen = screenElement(page, "Saved");
  await expect(screen.getByRole("heading", { name: "Saved content" })).toBeVisible();

  // An editor that saves by delete-and-rename leaves the path missing for a moment.
  await design.removeFile("screens/saved.html");

  await expect(screenDiagnostics(page, "Saved")).toHaveText([
    "Could not load screens/saved.html.",
    "Showing the last valid version of this screen.",
  ]);
  await expect(screen.getByRole("heading", { name: "Saved content" })).toBeVisible();
  expect(await frameSize(page, "Saved")).toEqual({ width: 390, height: 1080 });
});
