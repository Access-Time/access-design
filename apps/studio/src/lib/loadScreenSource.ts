import { screenSourcePath } from "@access-design/shared/snapshot";
import type { ScreenSource } from "@access-design/shared/screenSource";
import type { ScreenMetadata } from "@access-design/shared/screenMetadata";
import { designResourceUrl } from "./designResourceUrl";
import { isScreenMetadata } from "./isScreenMetadata";
import { staticCanvasData } from "./staticCanvas";

/**
 * Loads a screen file with its metadata. The live Studio page asks the local
 * process for both. A static entry document has the metadata from its build,
 * and loads the screen file from its static URL.
 */
export async function loadScreenSource(path: string): Promise<ScreenSource> {
  if (staticCanvasData()) {
    const metadata = staticScreenMetadata(path);
    const response = await fetch(designResourceUrl(path), { cache: "no-store" });
    if (!response.ok) throw new Error(`Could not load ${path}.`);
    return { source: nonEmpty(path, await response.text()), metadata };
  }
  const url = new URL(screenSourcePath, window.location.href);
  url.searchParams.set("path", path);
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`Could not load ${path}.`);
  const data: unknown = await response.json();
  if (!isScreenSource(data)) throw new Error("The local process sent an unexpected screen source.");
  return { source: nonEmpty(path, data.source), metadata: data.metadata };
}

/** Reads only the metadata. A static entry document already has it, so no file is loaded. */
export async function loadScreenMetadata(path: string): Promise<ScreenMetadata> {
  return staticCanvasData() ? staticScreenMetadata(path) : (await loadScreenSource(path)).metadata;
}

function staticScreenMetadata(path: string): ScreenMetadata {
  const screen = staticCanvasData()?.screens.find((record) => record.path === path);
  if (!screen) throw new Error(`${path} is not in this build of the canvas.`);
  return screen.metadata;
}

function nonEmpty(path: string, source: string): string {
  if (source.trim() === "") throw new Error(`${path} is empty. It may still be being written.`);
  return source;
}

function isScreenSource(value: unknown): value is ScreenSource {
  if (typeof value !== "object" || value === null || !("source" in value) || typeof value.source !== "string") return false;
  return "metadata" in value && isScreenMetadata(value.metadata);
}
