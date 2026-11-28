import type { ScreenMetadata } from "./screenMetadata.js";

/** Source and metadata from the same file read, so edits cannot mix versions. */
export interface ScreenSource {
  source: string;
  metadata: ScreenMetadata;
}
