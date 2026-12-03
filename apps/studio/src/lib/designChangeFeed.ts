import type { EmbeddedFiles, EntryDocumentData } from "@access-design/shared/entryDocument";
import { designEventsPath, type DesignChange, type DesignFolderData, type LiveRevision } from "@access-design/shared/snapshot";
import type { DesignChangeSet } from "./designChanges";
import { isDesignFolderData, isLiveRevision } from "./designFolderData";
import { ResourceVersions } from "./resourceVersions";

export type ChangeListener = (changes: DesignChangeSet) => void;

/** The design folder data and its changes. */
export interface DesignChangeFeed {
  /** Files carried in the entry document for an exported canvas. */
  embeddedFiles?: EmbeddedFiles;
  subscribe(listener: ChangeListener): () => void;
  /** Counts the changes to `path`, so resource URLs change when the file changes. */
  versionOf(path: string): number;
  /** The data of the latest change, or of the entry document before any change. */
  data(): DesignFolderData;
  /** Why the local process could not read the design folder, with the same data. */
  readError(): string | undefined;
}

/**
 * Starts from the data of the entry document. Only a live document follows the
 * event stream of the local process. Each message carries the data at its
 * revision. A message at the known revision changes nothing. The next revision
 * notifies its paths. A message that skips revisions, or one from a restarted
 * process, means that changes were missed, so listeners get `"all"`.
 * `EventSource` reconnects by itself.
 */
export function createDesignChangeFeed(start: EntryDocumentData) {
  const listeners = new Set<ChangeListener>();
  const versions = new ResourceVersions();
  let data: DesignFolderData = { pages: start.pages, screens: start.screens };
  let known: LiveRevision | undefined = start.live;
  let readError = start.live?.readError;
  const feed: DesignChangeFeed = {
    ...(start.embeddedFiles && { embeddedFiles: start.embeddedFiles }),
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
    if (!change || !known) return;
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
    /** Opens the event stream of a live document. Returns the function that closes it. */
    connect(): () => void {
      if (!start.live) return () => {};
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
