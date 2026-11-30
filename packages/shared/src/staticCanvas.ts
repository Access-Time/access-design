import type { ScreenMetadata } from "./screenMetadata.js";
import type { DesignFolderSnapshot, ScreenRecord } from "./snapshot.js";

/**
 * The design folder as `access-design build` found it. The entry document
 * carries it, because a static server cannot list folders or parse screens.
 * Screen sources and resources stay in their files and load by URL.
 */
export interface StaticCanvasData extends DesignFolderSnapshot {
  screens: StaticScreenRecord[];
}

export interface StaticScreenRecord extends ScreenRecord {
  metadata: ScreenMetadata;
}

/** The ID of the `<script type="application/json">` element that holds the `StaticCanvasData`. */
export const staticCanvasDataId = "access-design-static-canvas";

/** The Studio build file that `access-design build` turns into a static entry document. */
export const staticCanvasTemplateName = "static-canvas.html";

/** The file name of the static entry document in the design folder. */
export const entryDocumentName = "index.html";
