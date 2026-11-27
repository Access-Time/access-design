/**
 * The design-folder paths that changed in one update, or `"all"` when the
 * viewer cannot know what changed, for example after it reconnects.
 */
export type DesignChangeSet = readonly string[] | "all";

/**
 * True when a change can affect one of `paths`. A changed folder affects every
 * path inside it, and a change inside a watched folder affects that folder.
 * Paths compare without letter case and Unicode normalization differences,
 * because common file systems ignore them. An extra match only causes an
 * extra read.
 */
export function changeAffects(changes: DesignChangeSet, paths: Iterable<string>): boolean {
  if (changes === "all") return true;
  const changed = changes.map(comparablePath);
  for (const path of paths) {
    const watched = comparablePath(path);
    if (changed.some((item) => item === watched || watched.startsWith(`${item}/`) || item.startsWith(`${watched}/`))) {
      return true;
    }
  }
  return false;
}

/** A path in the form that changes compare: NFC and lower case. */
export function comparablePath(path: string): string {
  return path.normalize("NFC").toLowerCase();
}
