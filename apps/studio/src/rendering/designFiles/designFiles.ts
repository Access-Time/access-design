import type { LinkResource } from "../resourceUrls";
import type { ReadStyleSheet } from "../screenStyles";
import type { InstallFonts } from "../screenStyleSheets";

/**
 * How Studio reads the files of the design folder. Served files come over
 * HTTP from the folder of the entry document. Embedded files come from an
 * exported entry document.
 */
export interface DesignFiles {
  /** The URL of a design file. Relative references in the file resolve against it. */
  urlOf(path: string): URL;
  /** Starts the reads of one screen and its resources. */
  readScreen(path: string): ScreenFiles;
  /**
   * Registers the fonts of an adopted stylesheet that the browser would not
   * load from their URLs. Without it, the browser loads fonts by URL.
   */
  installFonts?: InstallFonts;
}

/** The reads of one screen. It records each design file that the screen uses. */
export interface ScreenFiles {
  /** The HTML of the screen. Rejects when the screen cannot be read. */
  source(): Promise<string>;
  /** Gives the URL at which the screen loads a resource. */
  link: LinkResource;
  /** Reads a stylesheet at a URL that `link` gave. `undefined` means that it does not exist. */
  readStyleSheet: ReadStyleSheet;
  /**
   * The design files that the screen used so far, also those that do not
   * exist, so creating one of them later can load the screen again.
   */
  readonly dependencies: ReadonlySet<string>;
  /** Problems with the files of the screen that its frame shows, such as a file an export does not contain. */
  problems(): readonly string[];
}
