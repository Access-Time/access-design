import { useEffect, useState } from "react";
import { designEventsPath, type DesignChange } from "../../design/snapshot";
import type { DesignChangeSet } from "../lib/designChanges";

type ChangeListener = (changes: DesignChangeSet) => void;

/** Calls `listener` after each design-folder change until the returned function is called. */
export type SubscribeToChanges = (listener: ChangeListener) => () => void;

/** Delivers design-folder changes to the parts of the viewer that read files. */
export interface DesignChanges {
  /**
   * False until the change stream is open. Read files only after that, so a
   * change between the first read and the opening of the stream is never missed.
   */
  connected: boolean;
  /** Stable for the life of the viewer. */
  subscribe: SubscribeToChanges;
}

/**
 * Follows the change stream of the local process. A message that skips a
 * revision, or a reconnect to a process at another revision, means that
 * changes were missed, so listeners get `"all"`. `EventSource` reconnects by itself.
 */
export function useDesignChanges(): DesignChanges {
  const [listeners] = useState(() => new Set<ChangeListener>());
  const [subscribe] = useState(() => {
    const add: SubscribeToChanges = (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    };
    return add;
  });
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    let revision: number | undefined;
    const events = new EventSource(designEventsPath.slice(1));
    events.onmessage = (event: MessageEvent<unknown>) => {
      const change = readChange(event.data);
      if (!change) return;
      if (revision === undefined) {
        revision = change.revision;
        setConnected(true);
        return;
      }
      if (change.revision === revision) return;
      const inOrder = change.revision === revision + 1;
      revision = change.revision;
      const changes: DesignChangeSet = inOrder && change.paths ? change.paths : "all";
      for (const listener of [...listeners]) listener(changes);
    };
    return () => events.close();
  }, [listeners]);

  return { connected, subscribe };
}

function readChange(data: unknown): DesignChange | undefined {
  if (typeof data !== "string") return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(data);
  } catch {
    return undefined;
  }
  if (typeof parsed !== "object" || parsed === null || !("revision" in parsed) || typeof parsed.revision !== "number") {
    return undefined;
  }
  if (!("paths" in parsed)) return { revision: parsed.revision };
  // A malformed path list counts as unknown, so everything is read again.
  return { revision: parsed.revision, paths: isPathList(parsed.paths) ? parsed.paths : null };
}

function isPathList(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item: unknown) => typeof item === "string");
}
