import { useEffect, useState } from "react";
import { readScreenMetadata } from "../../../design/screenMetadata";
import type { ScreenRecord } from "../../../design/snapshot";
import { screenSourceUrl } from "../../lib/screenSourceUrl";
import { loadScreenMetadata } from "../../rendering";

/**
 * Returns the name of every screen, read from its title with the filename as
 * the fallback. Navigation lists screens that the canvas does not render, so
 * it reads their names itself. A screen keeps its filename name until its
 * source loads, and keeps its last name if a later read fails.
 */
export function useScreenNames(screens: readonly ScreenRecord[], revision: number): ReadonlyMap<string, string> {
  const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map());

  useEffect(() => {
    let current = true;
    for (const screen of screens) {
      loadScreenMetadata(screenSourceUrl(screen.path), screen.path).then(
        ({ name }) => {
          if (!current) return;
          setNames((previous) => {
            if (previous.get(screen.path) === name) return previous;
            return new Map(previous).set(screen.path, name);
          });
        },
        () => undefined,
      );
    }
    return () => {
      current = false;
    };
  }, [screens, revision]);

  return names;
}

/** The name to show for a screen whose source has not loaded yet: the filename rule alone. */
export function provisionalScreenName(path: string): string {
  return readScreenMetadata({ title: "", meta: [] }, path.split("/").pop() ?? path).name;
}
