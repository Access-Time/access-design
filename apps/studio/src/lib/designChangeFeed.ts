import { designEventsPath, type DesignChange } from "@access-design/shared/snapshot";
import type { DesignChangeSet } from "./designChanges";
import { ResourceVersions } from "./resourceVersions";
import { staticCanvasData } from "./staticCanvas";

export type ChangeListener = (changes: DesignChangeSet) => void;

/** The changes to the design folder, as the local process reports them. */
export interface DesignChangeFeed {
  subscribe(listener: ChangeListener): () => void;
  /** Counts the changes to `path`, so resource URLs change when the file changes. */
  versionOf(path: string): number;
}

export function createDesignChangeFeed() {
  const listeners = new Set<ChangeListener>();
  const versions = new ResourceVersions();
  const feed: DesignChangeFeed = {
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    versionOf: (path) => versions.versionOf(path),
  };
  const notify = (changes: DesignChangeSet): void => {
    // New versions first, so listeners that reload get the new resource URLs.
    versions.record(changes);
    for (const listener of [...listeners]) listener(changes);
  };
  return {
    feed,
    /** A static entry document has no local process to follow, so it counts as connected at once and never changes. */
    connect(setConnected: (connected: boolean) => void) {
      if (staticCanvasData()) {
        setConnected(true);
        return () => {};
      }
      let last: { instanceId: string; revision: number } | undefined;
      const events = new EventSource(designEventsPath.slice(1));
      events.onmessage = (event: MessageEvent<unknown>) => {
        const change = readChange(event.data);
        if (!change) return;
        const previous = last;
        last = { instanceId: change.instanceId, revision: change.revision };
        // Studio reads everything when it starts, so the first message only connects.
        if (!previous) {
          setConnected(true);
          return;
        }
        // A restarted process counts revisions from 0 again, so its revisions
        // cannot be compared with the old ones. Files can have changed while it was stopped.
        if (change.instanceId !== previous.instanceId) {
          notify("all");
          return;
        }
        if (change.revision === previous.revision) return;
        const inOrder = change.revision === previous.revision + 1;
        notify(inOrder && change.paths ? change.paths : "all");
      };
      return () => events.close();
    },
  };
}

/** A message without a valid instance ID or revision is ignored, as the CLI in the same package always sends both. */
function readChange(data: unknown): DesignChange | undefined {
  if (typeof data !== "string") return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    return undefined;
  }
  if (
    typeof parsed !== "object" || parsed === null ||
    !("instanceId" in parsed) || typeof parsed.instanceId !== "string" ||
    !("revision" in parsed) || typeof parsed.revision !== "number"
  ) {
    return undefined;
  }
  const { instanceId, revision } = parsed;
  if (!("paths" in parsed)) return { instanceId, revision };
  // A malformed path list counts as unknown, so everything is read again.
  return { instanceId, revision, paths: isPathList(parsed.paths) ? parsed.paths : null };
}

function isPathList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item: unknown) => typeof item === "string");
}
