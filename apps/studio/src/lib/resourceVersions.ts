import { comparablePath, type DesignChangeSet } from "./designChanges";

/** Version resource URLs after relevant changes; unchanged shared assets keep one cached URL. */
export class ResourceVersions {
  private revision = 0;
  private allChangedAt = 0;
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

  versionOf(path: string): number {
    let version = this.allChangedAt;
    const segments = comparablePath(path).split("/");
    for (let length = 1; length <= segments.length; length += 1) {
      version = Math.max(version, this.changedAt.get(segments.slice(0, length).join("/")) ?? 0);
    }
    return version;
  }
}
