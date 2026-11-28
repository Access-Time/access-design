import type { DesignChangeFeed } from "../lib/designChangeFeed";
import type { DesignChangeSet } from "../lib/designChanges";

export function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}

export function changeFeed() {
  const listeners = new Set<(changes: DesignChangeSet) => void>();
  const feed: DesignChangeFeed = {
    subscribe(listener) { listeners.add(listener); return () => { listeners.delete(listener); }; },
    versionOf: () => 0,
  };
  return { feed, emit(changes: DesignChangeSet) { for (const listener of listeners) listener(changes); }, listeners };
}
