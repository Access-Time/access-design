import { comparablePath, type DesignChangeSet } from "./designChanges";

/**
 * Tracks a version for every design-folder file. A file's version changes
 * when a change touches the file or a folder above it. The renderer puts the
 * version into resource URLs, so screens that share an unchanged image or
 * font share one URL and one download, and a changed file gets a new URL that
 * the browser cannot answer from an earlier copy.
 */
export class ResourceVersions {
  private revision = 0;
  /** Revision of the last change that could touch every file. */
  private allChangedAt = 0;
  /** Revision of the last change to each changed path, in comparable form. */
  private readonly changedAt = new Map<string, number>();

  record(changes: DesignChangeSet): void {
    this.revision += 1;
    if (changes === "all") {
      this.allChangedAt = this.revision;
      this.changedAt.clear();
      return;
    }
    for (const path of changes) this.changedAt.set(comparablePath(path), this.revision);
  }

  /** The version of one file. It is 0 until a change touches the file. */
  versionOf(path: string): number {
    let version = this.allChangedAt;
    const segments = comparablePath(path).split("/");
    for (let length = 1; length <= segments.length; length += 1) {
      version = Math.max(version, this.changedAt.get(segments.slice(0, length).join("/")) ?? 0);
    }
    return version;
  }
}
