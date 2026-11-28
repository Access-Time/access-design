import { useEffect, useState } from "react";
import { createDesignChangeFeed, type DesignChangeFeed } from "../lib/designChangeFeed";

export interface DesignChanges {
  /**
   * False until the change stream is open. Read files only after that, so a
   * change between the first read and the opening of the stream is never missed.
   */
  connected: boolean;
  /** Stable for the life of the Studio page. */
  feed: DesignChangeFeed;
}

/**
 * Follows the change stream of the local process. A message that skips a
 * revision, or a reconnect to a process at another revision, means that
 * changes were missed, so listeners get `"all"`. `EventSource` reconnects by itself.
 */
export function useDesignChanges(): DesignChanges {
  const [stream] = useState(createDesignChangeFeed);
  const [connected, setConnected] = useState(false);
  useEffect(() => stream.connect(setConnected), [stream]);
  return { connected, feed: stream.feed };
}
