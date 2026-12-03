import type { EmbeddedFiles } from "@access-design/shared/entryDocument";
import { createLoadQueue } from "../../lib/loadQueue";
import { shareRequests } from "../../lib/shareRequests";
import { fetchText, prepareScreen, type PreparedScreen } from "../../rendering";

/**
 * Loads a screen for a frame. `signal` aborts a load that has not started.
 * Rejects like `prepareScreen`, or with the abort reason.
 */
export type LoadScreen = (
  sourceUrl: URL,
  screenPath: string,
  versionOf: (path: string) => number,
  signal: AbortSignal,
  embeddedFiles?: EmbeddedFiles,
) => Promise<PreparedScreen>;

/**
 * Screens that load at the same time. More at once can make Chrome refuse
 * requests (`net::ERR_INSUFFICIENT_RESOURCES`) in a large design folder.
 */
const maxScreenLoads = 12;

const screenLoads = createLoadQueue(maxScreenLoads);
const readStyleSheet = shareRequests(fetchText);

/** Loads at most `maxScreenLoads` screens at a time. Screens share each version of a stylesheet. */
export const loadScreen: LoadScreen = (sourceUrl, screenPath, versionOf, signal, embeddedFiles) =>
  screenLoads.run(() => prepareScreen(sourceUrl, screenPath, versionOf, readStyleSheet, embeddedFiles), signal);
