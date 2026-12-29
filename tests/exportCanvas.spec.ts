import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { expect, test } from "@playwright/test";
import { hasExportMarker, shareContentSecurityPolicy } from "../apps/share-server/convex/shareRules.js";
import { createDesignFolder } from "./support/designFolder.js";
import { sampleColors, sampleDesignFiles, sampleScreenTitle } from "./support/sampleScreen.js";
import { screenHtml, screenElement } from "./support/screenSources.js";
import { startStaticServer, type StaticServer } from "./support/staticServer.js";
import { runCli } from "./support/studioProcess.js";

const shareHeaders = {
  "Content-Type": "text/html; charset=utf-8",
  "Content-Security-Policy": shareContentSecurityPolicy,
  "Cache-Control": "no-store",
};

for (const target of ["file", "sandbox", "share server"] as const) {
  test(`exports an interactive offline canvas to a ${target}`, async ({ page }) => {
    const files = await sampleDesignFiles();
    const detailPath = "screens/details.html";
    const folder = await createDesignFolder({
      ...files,
      [detailPath]: screenHtml({
        title: "Details",
        css: `body { width: 320px; height: 440px; background-image: image-set("../images/mark.svg" 1x); }
          p { --mark: url("../images/other.svg"); background-image: var(--mark); }`,
        body: `<img alt="Responsive mark" srcset="../images/mark.svg 1x, ../images/mark.svg 2x"><p>Review</p>`,
      }),
      "images/other.svg": '<svg xmlns="http://www.w3.org/2000/svg" width="18" height="18"><circle cx="9" cy="9" r="9"/></svg>',
      "screens/unselected.html": screenHtml({ title: "Unselected screen" }),
    });
    let server: StaticServer | undefined;
    try {
      const fullCanvas = target !== "file";
      const selectors = fullCanvas ? [sampleScreenTitle, detailPath] : [sampleScreenTitle];
      const output = path.join(folder.projectDir, "review.html");
      const result = await runCli(["export", ...selectors, "--output", output], folder.projectDir);
      expect(result.exitCode, result.stderr).toBe(0);
      await rm(folder.designDir, { recursive: true });

      const html = await readFile(output, "utf8");
      expect(html).not.toContain("Unselected screen");
      await page.setViewportSize({ width: 540, height: 380 });
      const surface = target === "sandbox" ? page.frameLocator("iframe") : page;
      if (target === "file") {
        await page.goto(pathToFileURL(output).href);
      } else if (target === "share server") {
        expect(hasExportMarker(html), "the share server accepts the export that the CLI writes").toBe(true);
        server = await startStaticServer(folder.projectDir, "/s/", shareHeaders);
        await page.goto(`${server.url}review.html`);
        expect(await page.evaluate(() => window.origin), "the share runs in an opaque sandbox origin").toBe("null");
      } else {
        await page.evaluate((source) => {
          const frame = document.createElement("iframe");
          frame.setAttribute("sandbox", "allow-scripts");
          frame.style.cssText = "width: 480px; height: 240px; border: 0";
          frame.srcdoc = source;
          document.body.append(frame);
        }, html);
      }

      const pagesPanel = surface.getByRole("complementary", { name: "Page navigation" });
      await expect(pagesPanel.getByText("Pages", { exact: true })).toBeVisible();
      const pageLinks = pagesPanel.getByRole("navigation", { name: "Folder pages" });
      const allScreens = pageLinks.getByRole("button", { name: "All screens" });
      await expect(allScreens).toHaveAttribute("aria-current", "page");
      await expect(allScreens).toHaveCSS("background-color", "rgb(238, 242, 255)");
      await expect(allScreens.locator("svg")).toBeVisible();
      const booking = pageLinks.getByRole("button", { name: "Booking, 1 screen", exact: true });
      await expect.poll(async () => {
        const all = await allScreens.boundingBox();
        const row = await booking.boundingBox();
        return all !== null && row !== null && row.y >= all.y + all.height;
      }).toBe(true);
      await expect(surface.locator("[data-ad-screen]")).toHaveCount(selectors.length);
      await expect(surface.getByText("390 × 844")).toBeVisible();
      if (fullCanvas) {
        await expect(surface.getByText("320 × 440")).toBeVisible();
        const details = surface.locator('[data-ad-screen="screens/details.html"]');
        await expect(details.locator("ad-body")).toHaveCSS("background-image", /data:image\/svg\+xml/);
        await expect(details.getByText("Review")).toHaveCSS("background-image", /data:image\/svg\+xml/);
        const responsive = details.getByRole("img", { name: "Responsive mark" });
        await expect.poll(() => responsive.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBeGreaterThan(0);
      }

      const screen = surface.locator("[data-ad-screen]").filter({ hasText: "Find your rhythm" });
      const heading = screen.getByRole("heading", { name: "Find your rhythm" });
      await expect(heading).toHaveCSS("color", sampleColors.text);
      await expect.poll(() => heading.evaluate(async (node) => {
        const fonts = await node.ownerDocument.fonts.ready;
        return [...fonts].some((face) => face.family.includes("Fixture Script") && face.status === "loaded");
      })).toBe(true);
      const image = screen.getByRole("img", { name: "Common Ground mark" });
      await expect.poll(() => image.evaluate((node: HTMLImageElement) => node.naturalWidth)).toBe(30);
      await expect(screen.locator("main")).toHaveCSS("background-image", /data:image\/svg\+xml/);
      if (target === "file") {
        await expect(screenElement(page, sampleScreenTitle).locator("script")).toHaveCount(0);
      }

      const transform = () => surface.locator(".canvas-world").evaluate((node) => getComputedStyle(node).transform);
      const fitted = await transform();
      const canvas = surface.getByRole("main", { name: "Canvas" });
      // Screens must be inside the canvas and clear of the Pages panel, which floats over it.
      const framesInsideCanvas = () => canvas.evaluate((node) => {
        const bounds = node.getBoundingClientRect();
        const panel = node.ownerDocument.querySelector(".page-panel")?.getBoundingClientRect();
        return [...node.querySelectorAll(".screen-frame")].every((frame) => {
          const rect = frame.getBoundingClientRect();
          const clearOfPanel = !panel || rect.left >= panel.right || rect.top >= panel.bottom;
          return rect.top >= bounds.top && rect.bottom <= bounds.bottom && rect.left >= bounds.left && rect.right <= bounds.right && clearOfPanel;
        });
      });
      await expect.poll(framesInsideCanvas).toBe(true);
      await surface.getByRole("button", { name: "Zoom in" }).click();
      await expect.poll(transform).not.toBe(fitted);
      const zoomed = await transform();
      await canvas.press("ArrowRight");
      await expect.poll(transform).not.toBe(zoomed);
      await surface.getByRole("button", { name: "Fit", exact: true }).click();
      await expect.poll(transform).toBe(fitted);
      if (fullCanvas) {
        await booking.click();
        await expect(surface.locator("[data-ad-screen]")).toHaveCount(1);
        await expect(heading).toBeVisible();
        await pageLinks.getByRole("button", { name: "Uncategorized, 1 screen", exact: true }).click();
        await expect(surface.locator("[data-ad-screen]")).toHaveCount(1);
        await expect(surface.getByRole("figure", { name: "Details" })).toBeVisible();
        await allScreens.click();
        await expect(surface.locator("[data-ad-screen]")).toHaveCount(2);
        // The canvas reaches the left edge under the panel, so a screen is never cut at the panel's edge.
        // The fit leaves room for the open panel, and opening or closing the panel keeps the view.
        const canvasLeft = () => canvas.evaluate((node) => node.getBoundingClientRect().left);
        expect(await canvasLeft()).toBe(0);
        await expect.poll(framesInsideCanvas).toBe(true);
        await pagesPanel.getByRole("button", { name: "Collapse pages panel" }).click();
        await expect(pageLinks).toBeHidden();
        expect(await canvasLeft()).toBe(0);
        expect(await transform()).toBe(fitted);
        await expect.poll(framesInsideCanvas).toBe(true);
        await pagesPanel.getByRole("button", { name: "Expand pages panel" }).click();
        await expect(pageLinks).toBeVisible();
        expect(await transform()).toBe(fitted);
        await expect.poll(framesInsideCanvas).toBe(true);
      }
    } finally {
      await server?.close();
      await folder.dispose();
    }
  });
}

test("a missing or ambiguous selector fails without writing an export", async () => {
  const folder = await createDesignFolder({
    "screens/a.html": screenHtml({ title: "Home" }),
    "screens/b.html": screenHtml({ title: "Home" }),
  });
  try {
    const args = ["--output", "review.html"];
    const ambiguous = await runCli(["export", "Home", ...args], folder.projectDir);
    expect(ambiguous.exitCode).toBe(1);
    expect(ambiguous.stderr).toContain('Screen name "Home" is ambiguous. Use one of these paths: screens/a.html, screens/b.html.');
    const missing = await runCli(["export", "screens/a.html", "Unknown", ...args], folder.projectDir);
    expect(missing.exitCode).toBe(1);
    expect(missing.stderr).toContain('No screen matches "Unknown"');
    await expect(readFile(path.join(folder.projectDir, "review.html"))).rejects.toMatchObject({ code: "ENOENT" });
  } finally {
    await folder.dispose();
  }
});
