import { createLoadQueue } from "../../lib/loadQueue";
import { prepareScreen, type DesignFiles, type PreparedScreen } from "../../rendering";

/**
 * Loads a screen for a frame from the design files. `signal` aborts a load
 * that has not started. Rejects like `prepareScreen`, or with the abort reason.
 */
export type LoadScreen = (screenPath: string, files: DesignFiles, signal: AbortSignal) => Promise<PreparedScreen>;

/**
 * Screens that load at the same time. More at once can make Chrome refuse
 * requests (`net::ERR_INSUFFICIENT_RESOURCES`) in a large design folder.
 */
const maxScreenLoads = 12;

const screenLoads = createLoadQueue(maxScreenLoads);

/** Loads at most `maxScreenLoads` screens at a time. */
export const loadScreen: LoadScreen = (screenPath, files, signal) =>
  screenLoads.run(() => prepareScreen(screenPath, files), signal);
