import { useEffect, useRef, useState } from "react";
import { readScreenMetadata } from "../../../design/screenMetadata";
import type { ScreenRecord } from "../../../design/snapshot";
import type { DesignChangeFeed } from "../../hooks/useDesignChanges";
import { changeAffects } from "../../lib/designChanges";
import { screenSourceUrl } from "../../lib/screenSourceUrl";
import { loadScreenMetadata } from "../../rendering";

/**
 * Returns the name of every screen, read from its title with the filename as
 * the fallback. Navigation lists screens that the canvas does not render, so
 * it reads their names itself. A name is read when its screen appears and
 * again when a change touches its source. A screen keeps its filename name
 * until its source loads, and keeps its last name if a later read fails.
 */
export function useScreenNames(screens: readonly ScreenRecord[], changes: DesignChangeFeed): ReadonlyMap<string, string> {
  const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map());
  /** The newest read of each listed screen. Older reads that finish later are ignored. */
  const reads = useRef(new Map<string, number>());
  const nextRead = useRef(0);
  const readName = useRef<(path: string) => void>(() => undefined);
  readName.current = (path) => {
    const id = ++nextRead.current;
    reads.current.set(path, id);
    loadScreenMetadata(screenSourceUrl(path), path).then(
      ({ name }) => {
        if (reads.current.get(path) !== id) return;
        setNames((previous) => (previous.get(path) === name ? previous : new Map(previous).set(path, name)));
      },
      () => undefined,
    );
  };

  // Read the names of new screens. Forget screens that are gone, so a screen
  // that comes back later is read again.
  useEffect(() => {
    const listed = new Set(screens.map((screen) => screen.path));
    for (const path of [...reads.current.keys()]) if (!listed.has(path)) reads.current.delete(path);
    for (const path of listed) if (!reads.current.has(path)) readName.current(path);
    setNames((previous) => {
      if ([...previous.keys()].every((path) => listed.has(path))) return previous;
      return new Map([...previous].filter(([path]) => listed.has(path)));
    });
  }, [screens]);

  useEffect(
    () =>
      changes.subscribe((changed) => {
        for (const path of [...reads.current.keys()]) if (changeAffects(changed, [path])) readName.current(path);
      }),
    [changes],
  );

  return names;
}

/** The name to show for a screen whose source has not loaded yet: the filename rule alone. */
export function provisionalScreenName(path: string): string {
  return readScreenMetadata({ title: "", meta: [] }, path.split("/").pop() ?? path).name;
}
