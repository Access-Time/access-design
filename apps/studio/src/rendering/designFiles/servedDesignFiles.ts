import { designPathOf, designResourceUrl } from "../../lib/designResourceUrl";
import { fetchWithRetry } from "../../lib/fetchWithRetry";
import { shareRequests } from "../../lib/shareRequests";
import { fetchText, type ReadStyleSheet } from "../screenStyles";
import type { DesignFiles, ScreenFiles } from "./designFiles";

/** Versions resource URLs to bypass cached images and fonts after edits. */
const versionParameter = "ad-v";

/**
 * Reads the design files over HTTP from the folder of the entry document, as
 * `access-design run` and a static host serve them. `versionOf` counts the
 * changes to a file, so its URL changes when the file changes. Screens share
 * each version of a stylesheet that `readStyleSheet` reads.
 */
export function servedDesignFiles(
  versionOf: (path: string) => number,
  readStyleSheet: ReadStyleSheet = shareRequests(fetchText),
): DesignFiles {
  return {
    urlOf: (path) => designResourceUrl(path),
    readScreen(screenPath): ScreenFiles {
      const dependencies = new Set([screenPath]);
      return {
        source: () => loadScreenSource(designResourceUrl(screenPath), screenPath),
        link(url) {
          const dependency = designPathOf(url);
          if (dependency === undefined) return url.href;
          dependencies.add(dependency);
          const versioned = new URL(url);
          versioned.searchParams.set(versionParameter, String(versionOf(dependency)));
          return versioned.href;
        },
        readStyleSheet,
        dependencies,
        problems: () => [],
      };
    },
  };
}

/** The screen source is never cached, so it needs no version. */
async function loadScreenSource(url: URL, screenPath: string): Promise<string> {
  const response = await fetchWithRetry(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`Could not load ${screenPath}.`);
  const text = await response.text();
  if (text.trim() === "") throw new Error(`${screenPath} is empty. It may still be being written.`);
  return text;
}
