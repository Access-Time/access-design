import { designEventsPath, type DesignChange, type DesignFolderData, type LiveRevision } from "@access-design/shared/snapshot";
import type { DesignChangeSet } from "./designChanges";
import { isDesignFolderData, isLiveRevision } from "./designFolderData";
import { ResourceVersions } from "./resourceVersions";

export type ChangeListener = (changes: DesignChangeSet) => void;

/** The design folder data and its changes. */
export interface DesignChangeFeed {
  subscribe(listener: ChangeListener): () => void;
  /** Counts the changes to `path`, so resource URLs change when the file changes. */
  versionOf(path: string): number;
  /** The data of the latest change, or of the entry document before any change. */
  data(): DesignFolderData;
  /** Why the local process could not read the design folder, with the same data. */
  readError(): string | undefined;
}

/** The data of an entry document that does not change, such as a built or exported one. */
export function fixedChangeFeed(start: DesignFolderData): DesignChangeFeed {
  const data: DesignFolderData = { pages: start.pages, screens: start.screens };
  return {
    subscribe: () => () => {},
    versionOf: () => 0,
    data: () => data,
    readError: () => undefined,
  };
}

/**
 * Starts from the data and revision of a live entry document, then follows the
 * event stream of the local process. Each message carries the data at its
 * revision. A message at the known revision changes nothing. The next revision
 * notifies its paths. A message that skips revisions, or one from a restarted
 * process, means that changes were missed, so listeners get `"all"`.
 * `EventSource` reconnects by itself.
 */
export function liveChangeFeed(start: DesignFolderData, revision: LiveRevision) {
  const listeners = new Set<ChangeListener>();
  const versions = new ResourceVersions();
  let data: DesignFolderData = { pages: start.pages, screens: start.screens };
  let known: LiveRevision = revision;
  let readError = revision.readError;
  const feed: DesignChangeFeed = {
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    versionOf: (path) => versions.versionOf(path),
    data: () => data,
    readError: () => readError,
  };
  const receive = (message: unknown): void => {
    const change = readChange(message);
    if (!change) return;
    const previous = known;
    known = { instanceId: change.instanceId, revision: change.revision };
    const sameProcess = change.instanceId === previous.instanceId;
    if (sameProcess && change.revision === previous.revision) return;
    data = { pages: change.pages, screens: change.screens };
    readError = change.readError;
    const inOrder = sameProcess && change.revision === previous.revision + 1;
    const changes = inOrder && change.paths ? change.paths : "all";
    // New data and versions first, so listeners that read again get them.
    versions.record(changes);
    for (const listener of [...listeners]) listener(changes);
  };
  return {
    feed,
    /** Opens the event stream. Returns the function that closes it. */
    connect(): () => void {
      const events = new EventSource(designEventsPath.slice(1));
      events.onmessage = (event: MessageEvent<unknown>) => receive(event.data);
      return () => events.close();
    },
  };
}

/** A message without valid data is ignored, as the CLI in the same package always sends it. */
function readChange(message: unknown): DesignChange | undefined {
  if (typeof message !== "string") return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(message);
  } catch {
    return undefined;
  }
  if (!isLiveRevision(parsed) || !isDesignFolderData(parsed)) return undefined;
  const { instanceId, revision, readError, pages, screens } = parsed;
  const change: DesignChange = readError === undefined ? { instanceId, revision, pages, screens } : { instanceId, revision, readError, pages, screens };
  if (!("paths" in parsed)) return change;
  // A malformed path list counts as unknown, so everything is read again.
  return { ...change, paths: isPathList(parsed.paths) ? parsed.paths : null };
}

function isPathList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item: unknown) => typeof item === "string");
}
