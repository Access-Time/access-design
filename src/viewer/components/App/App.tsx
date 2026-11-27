import { useCallback, useEffect, useMemo, useReducer, useState } from "react";
import { isInPage, screensFolder } from "../../../design/pages";
import { workspaceSnapshotPath, type ScreenRecord, type WorkspaceSnapshot } from "../../../design/snapshot";
import { useDesignChanges } from "../../hooks/useDesignChanges";
import { changeAffects } from "../../lib/designChanges";
import { Canvas, type CanvasMessage } from "../Canvas";
import { PagesPanel } from "../PagesPanel";
import { initialViewerState, viewerReducer, type ViewerState } from "./viewerState";

export function App() {
  const [state, dispatch] = useReducer(viewerReducer, initialViewerState);
  const [panelOpen, setPanelOpen] = useState(true);
  const changes = useDesignChanges();
  const { connected, subscribe } = changes;

  // Read the folder once the change stream is open, and again after each change
  // below `screens/`. Only the newest read is applied.
  useEffect(() => {
    if (!connected) return;
    let active = true;
    let latest = 0;
    const load = (): void => {
      const id = ++latest;
      const isCurrent = (): boolean => active && id === latest;
      loadSnapshot().then(
        (snapshot) => isCurrent() && dispatch({ type: "snapshotLoaded", snapshot }),
        (error: unknown) =>
          isCurrent() && dispatch({ type: "snapshotFailed", message: error instanceof Error ? error.message : String(error) }),
      );
    };
    load();
    const unsubscribe = subscribe((changed) => {
      if (changeAffects(changed, [screensFolder])) load();
    });
    return () => {
      active = false;
      unsubscribe();
    };
  }, [connected, subscribe]);

  const { snapshot, selectedPage, focusedScreen, viewRequest } = state;
  const shownScreens = useMemo(
    () => snapshot?.screens.filter((screen) => selectedPage === null || isInPage(screen.page, selectedPage)) ?? [],
    [snapshot, selectedPage],
  );

  const selectPage = (page: string | null): void => dispatch({ type: "selectPage", page });
  const focusScreen = (screen: ScreenRecord): void => dispatch({ type: "focusScreen", screen });
  const clearFocus = useCallback(() => dispatch({ type: "clearFocus" }), []);

  return (
    <div className="surface">
      {snapshot && (
        <PagesPanel
          snapshot={snapshot}
          subscribe={subscribe}
          selectedPage={selectedPage}
          focusedScreen={focusedScreen}
          open={panelOpen}
          onToggle={() => setPanelOpen((open) => !open)}
          onSelectPage={selectPage}
          onFocusScreen={focusScreen}
        />
      )}
      <Canvas
        screens={shownScreens}
        subscribe={subscribe}
        focusedScreen={focusedScreen}
        viewRequest={viewRequest}
        panelOpen={panelOpen}
        showGroupLabels={selectedPage === null}
        onClearFocus={clearFocus}
        message={canvasMessage(state, shownScreens)}
      />
    </div>
  );
}

function canvasMessage(state: ViewerState, shownScreens: readonly ScreenRecord[]): CanvasMessage | undefined {
  if (!state.snapshot) return state.loadError === undefined ? undefined : { title: state.loadError, alert: true };
  if (shownScreens.length > 0) return undefined;
  if (state.snapshot.screens.length === 0) {
    return { title: "No HTML screens found.", detail: "Add an HTML file to the screens folder to see it here." };
  }
  // The prototype says "category". The glossary names folders pages, so the copy says "page".
  return { title: "No screens on this page.", detail: "Add an HTML file to this folder to see it here." };
}

async function loadSnapshot(): Promise<WorkspaceSnapshot> {
  const response = await fetch(workspaceSnapshotPath.slice(1), { cache: "no-store" });
  if (!response.ok) throw new Error(`Could not read the design folder: HTTP ${response.status}`);
  const data: unknown = await response.json();
  if (!isWorkspaceSnapshot(data)) throw new Error("The local process sent an unexpected workspace snapshot.");
  return data;
}

function isWorkspaceSnapshot(value: unknown): value is WorkspaceSnapshot {
  if (typeof value !== "object" || value === null) return false;
  if (!("pages" in value) || !Array.isArray(value.pages) || !("screens" in value) || !Array.isArray(value.screens)) {
    return false;
  }
  const hasString = (record: unknown, key: string): boolean =>
    typeof record === "object" && record !== null && typeof Reflect.get(record, key) === "string";
  return (
    value.pages.every((page: unknown) => hasString(page, "path")) &&
    value.screens.every((screen: unknown) => hasString(screen, "path") && hasString(screen, "page"))
  );
}
