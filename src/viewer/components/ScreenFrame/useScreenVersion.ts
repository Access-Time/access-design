import { useEffect, useState } from "react";
import type { DesignChangeFeed } from "../../hooks/useDesignChanges";
import { changeAffects, type DesignChangeSet } from "../../lib/designChanges";
import { screenSourceUrl } from "../../lib/screenSourceUrl";
import { prepareScreen, type PreparedScreen } from "../../rendering";

export type FrameState =
  | { status: "loading" }
  | { status: "failed"; message: string }
  /** `rejected` holds the problems of a newer version that did not replace `screen`. */
  | { status: "ready"; screen: PreparedScreen; rejected?: string[] };

/**
 * Loads a screen, then loads it again whenever a change touches its source or
 * one of the files that it references. Changes to other files leave the shown
 * version, and its DOM, untouched.
 *
 * One load runs at a time. Changes that arrive during a load are kept and
 * checked against the dependencies of the version that the load returns, so a
 * change in the middle of a load is never lost.
 */
export function useScreenVersion(path: string, changes: DesignChangeFeed): FrameState {
  const [state, setState] = useState<FrameState>({ status: "loading" });

  useEffect(() => {
    let active = true;
    let loading = false;
    let dependencies: ReadonlySet<string> = new Set([path]);
    /** Changes seen while a load runs. */
    let missed: DesignChangeSet = [];

    const finish = (nextDependencies: ReadonlySet<string>): void => {
      loading = false;
      dependencies = nextDependencies;
      if (changeAffects(missed, dependencies)) load();
    };
    const load = (): void => {
      loading = true;
      missed = [];
      prepareScreen(screenSourceUrl(path), path, changes.versionOf).then(
        (screen) => {
          if (!active) return;
          setState((previous) => acceptVersion(previous, screen));
          // A rejected version leaves the earlier one on screen, so its files still matter.
          finish(screen.diagnostics.length > 0 ? new Set([...dependencies, ...screen.dependencies]) : screen.dependencies);
        },
        (error: unknown) => {
          if (!active) return;
          setState((previous) => acceptFailure(previous, error instanceof Error ? error.message : String(error)));
          finish(dependencies);
        },
      );
    };

    const unsubscribe = changes.subscribe((changed) => {
      if (loading) missed = merge(missed, changed);
      else if (changeAffects(changed, dependencies)) load();
    });
    load();
    return () => {
      active = false;
      unsubscribe();
    };
  }, [path, changes]);

  return state;
}

function merge(a: DesignChangeSet, b: DesignChangeSet): DesignChangeSet {
  return a === "all" || b === "all" ? "all" : [...a, ...b];
}

/**
 * A version with metadata diagnostics does not replace a valid shown version.
 * On first load, or when the shown version has diagnostics too, it is shown with
 * CSS or fallback sizes for the affected axes.
 */
function acceptVersion(previous: FrameState, next: PreparedScreen): FrameState {
  const keepPrevious =
    previous.status === "ready" && next.diagnostics.length > 0 && previous.screen.diagnostics.length === 0;
  if (keepPrevious) return { ...previous, rejected: next.diagnostics.map((diagnostic) => diagnostic.message) };
  return { status: "ready", screen: next };
}

/** A failed reload, such as a file read during a save, keeps the shown version. */
function acceptFailure(previous: FrameState, message: string): FrameState {
  if (previous.status === "ready") return { ...previous, rejected: [message] };
  return { status: "failed", message };
}
