import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { Page } from "@playwright/test";
import type { DesignFiles } from "./designFolder.js";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));

/**
 * The frozen prototype reference. It is not versioned with the product (it
 * lives in the gitignored `.james/` planning folder), so a checkout without it,
 * such as a Git worktree, can point at it with `ACCESS_DESIGN_REFERENCE_DIR`.
 */
export const referenceDir =
  process.env.ACCESS_DESIGN_REFERENCE_DIR ?? path.join(repoRoot, ".james/html-design-canvas/docs/design/reference");

export const referenceAvailable = existsSync(path.join(referenceDir, "REFERENCE.json"));

/** The standalone prototype page. Opened from a file URL, it renders its embedded sample without a server. */
export const referencePageUrl = (): string => `file://${path.join(referenceDir, "index.html")}`;

/** Hashes the reference files listed in its checksum manifest, so tests can prove it is the frozen version and stays unchanged. */
export async function referenceChecksums(): Promise<{ expected: Record<string, string>; actual: Record<string, string> }> {
  const manifest = JSON.parse(await readFile(path.join(referenceDir, "REFERENCE.json"), "utf8")) as {
    sha256: Record<string, string>;
  };
  const actual: Record<string, string> = {};
  for (const file of Object.keys(manifest.sha256)) {
    actual[file] = createHash("sha256").update(await readFile(path.join(referenceDir, file))).digest("hex");
  }
  return { expected: manifest.sha256, actual };
}

/** The HTML-only comparison fixture (see tests/fixtures/comparison/README.md). */
export async function comparisonDesignFiles(): Promise<DesignFiles> {
  const root = fileURLToPath(new URL("../fixtures/comparison/.design", import.meta.url));
  const files: DesignFiles = {};
  async function visit(dir: string): Promise<void> {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) await visit(full);
      else files[path.relative(root, full).split(path.sep).join("/")] = await readFile(full);
    }
  }
  await visit(root);
  return files;
}

export interface PixelDiff {
  /** Pixels whose largest channel difference is above the threshold. */
  mismatched: number;
  total: number;
  /** The largest channel difference found anywhere. */
  maxDelta: number;
  /** A PNG that marks mismatched pixels in red over a faded copy of the first image. */
  diffPng: Buffer;
}

/**
 * Compares two equally sized PNG screenshots pixel by pixel. The work runs in
 * the browser's canvas, so the suite needs no image library.
 */
export async function diffScreenshots(page: Page, first: Buffer, second: Buffer, threshold: number): Promise<PixelDiff> {
  const result = await page.evaluate(
    async ({ first, second, threshold }) => {
      const load = async (base64: string): Promise<ImageBitmap> => {
        const bytes = Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
        return createImageBitmap(new Blob([bytes], { type: "image/png" }));
      };
      const [a, b] = await Promise.all([load(first), load(second)]);
      if (a.width !== b.width || a.height !== b.height) {
        throw new Error(`Screenshot sizes differ: ${a.width}x${a.height} and ${b.width}x${b.height}`);
      }
      const pixels = (image: ImageBitmap): Uint8ClampedArray => {
        const context = new OffscreenCanvas(image.width, image.height).getContext("2d")!;
        context.drawImage(image, 0, 0);
        return context.getImageData(0, 0, image.width, image.height).data;
      };
      const da = pixels(a);
      const db = pixels(b);
      const output = new OffscreenCanvas(a.width, a.height);
      const outputContext = output.getContext("2d")!;
      const marked = outputContext.createImageData(a.width, a.height);
      let mismatched = 0;
      let maxDelta = 0;
      for (let i = 0; i < da.length; i += 4) {
        const delta = Math.max(Math.abs(da[i]! - db[i]!), Math.abs(da[i + 1]! - db[i + 1]!), Math.abs(da[i + 2]! - db[i + 2]!));
        maxDelta = Math.max(maxDelta, delta);
        if (delta > threshold) {
          mismatched++;
          marked.data.set([255, 0, 0, 255], i);
        } else {
          const gray = (da[i]! + da[i + 1]! + da[i + 2]!) / 3;
          marked.data.set([gray, gray, gray, 70], i);
        }
      }
      outputContext.putImageData(marked, 0, 0);
      const png = new Uint8Array(await (await output.convertToBlob({ type: "image/png" })).arrayBuffer());
      let binary = "";
      for (const byte of png) binary += String.fromCharCode(byte);
      return { mismatched, total: da.length / 4, maxDelta, diffPng: btoa(binary) };
    },
    { first: first.toString("base64"), second: second.toString("base64"), threshold },
  );
  return { ...result, diffPng: Buffer.from(result.diffPng, "base64") };
}
