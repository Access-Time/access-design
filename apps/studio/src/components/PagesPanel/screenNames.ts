import type { ScreenRecord } from "@access-design/shared/snapshot";
import type { DesignChangeFeed } from "../../lib/designChangeFeed";
import { followRead, type FollowedRead } from "../../lib/followRead";
import { createLoadQueue } from "../../lib/loadQueue";
import { loadScreenMetadata } from "../../rendering";

/** Name reads at the same time. A large design folder lists hundreds of screens, and Chrome refuses large bursts. */
const maxNameReads = 6;
const nameReads = createLoadQueue(maxNameReads);
const readName = (path: string) => nameReads.run(() => loadScreenMetadata(path));

/**
 * Follows the name of each listed screen. Names are read only while subscribed
 * to a feed. A new subscription, for example after a React StrictMode cleanup,
 * reads every name again. By default, at most `maxNameReads` names are read at a time.
 */
export function createScreenNames(publish: (names: ReadonlyMap<string, string>) => void, load = readName) {
  let names: ReadonlyMap<string, string> = new Map();
  let listed: ReadonlySet<string> = new Set();
  let feed: DesignChangeFeed | undefined;
  const reads = new Map<string, FollowedRead>();

  const follow = (path: string, changes: DesignChangeFeed): void => {
    reads.set(path, followRead(changes, {
      watch: [path],
      load: () => load(path),
      loaded: ({ name }) => {
        if (names.get(path) === name) return;
        names = new Map(names).set(path, name);
        publish(names);
      },
      // The panel keeps the name it has. The read starts again on the next
      // change to the screen or the next update of the screen list.
      failed: () => undefined,
    }));
  };

  return {
    update(screens: readonly ScreenRecord[]) {
      listed = new Set(screens.map((screen) => screen.path));
      for (const [path, read] of reads) {
        if (listed.has(path)) continue;
        read.stop();
        reads.delete(path);
      }
      for (const path of listed) {
        const read = reads.get(path);
        if (read) read.retry();
        else if (feed) follow(path, feed);
      }
      if ([...names.keys()].some((path) => !listed.has(path))) {
        names = new Map([...names].filter(([path]) => listed.has(path)));
        publish(names);
      }
    },
    subscribe(changes: DesignChangeFeed) {
      feed = changes;
      for (const path of listed) follow(path, changes);
      return () => {
        feed = undefined;
        for (const read of reads.values()) read.stop();
        reads.clear();
      };
    },
  };
}
