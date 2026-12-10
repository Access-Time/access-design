import type { DesignFolderData } from "@access-design/shared/snapshot";

const cache = new WeakMap<DesignFolderData, ReadonlySet<string>>();

/**
 * The screen paths of the data. Every screen frame resolves its screen links
 * against the same data, so the set is built once for each data object.
 */
export function knownScreenPaths(data: DesignFolderData): ReadonlySet<string> {
  let paths = cache.get(data);
  if (!paths) {
    paths = new Set(data.screens.map((screen) => screen.path));
    cache.set(data, paths);
  }
  return paths;
}
