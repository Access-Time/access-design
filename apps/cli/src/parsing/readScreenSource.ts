import { readFile } from "node:fs/promises";
import path from "node:path";
import type { ScreenSource } from "@access-design/shared/screenSource";
import { readScreenDocument } from "../validation/screenDocument.js";
import { readScreenMetadata } from "./screenMetadata.js";

/** Reads a screen file once and parses its metadata from that same text. */
export async function readScreenSource(filePath: string): Promise<ScreenSource> {
  const source = await readFile(filePath, "utf8");
  return { source, metadata: readScreenMetadata(readScreenDocument(source).head, path.basename(filePath)) };
}
