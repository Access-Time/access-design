import { designPathOf, designResourceUrl } from "../lib/designResourceUrl";
import type { DesignFiles, ScreenFiles } from "../rendering";
import type { DesignFile } from "./designFiles";

/** The base URL of design files in memory. */
export const memoryDesignUrl = new URL("https://memory.access-design.test/design/");

/**
 * Design files in memory, for tests. A path that is not in `files` does not
 * exist: a screen rejects, and a stylesheet reads as `undefined`. A status
 * means that the file exists but cannot be read, so its read rejects. Links
 * keep their URLs and record each design file as a dependency, as served
 * files do.
 */
export function memoryDesignFiles(files: Record<string, DesignFile>, options: Pick<DesignFiles, "installFonts"> = {}) {
  const requested: string[] = [];
  const read = (url: URL): string | undefined => {
    const path = designPathOf(url, memoryDesignUrl);
    if (path === undefined) return undefined;
    requested.push(path);
    const file = Object.hasOwn(files, path) ? files[path] : undefined;
    if (typeof file === "object") throw new Error(`Could not load ${path}.`);
    return file;
  };
  const designFiles: DesignFiles = {
    ...options,
    urlOf: (path) => designResourceUrl(path, memoryDesignUrl),
    readScreen(screenPath): ScreenFiles {
      const dependencies = new Set([screenPath]);
      return {
        async source() {
          const text = read(designFiles.urlOf(screenPath));
          if (text === undefined) throw new Error(`Could not load ${screenPath}.`);
          return text;
        },
        link(url) {
          const path = designPathOf(url, memoryDesignUrl);
          if (path !== undefined) dependencies.add(path);
          return url.href;
        },
        readStyleSheet: async (url) => read(url),
        dependencies,
        problems: () => [],
      };
    },
  };
  return {
    files: designFiles,
    /** The design paths of the files that were read, in read order. */
    requested: (): readonly string[] => requested,
  };
}
