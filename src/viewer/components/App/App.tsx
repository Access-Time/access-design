import { useCallback, useEffect, useMemo, useState } from "react";
import { isInPage } from "../../../design/pages";
import { workspaceSnapshotPath, type ScreenRecord, type WorkspaceSnapshot } from "../../../design/snapshot";
import { useDesignRevision } from "../../hooks/useDesignRevision";
import { Canvas, type CanvasMessage, type ViewRequest } from "../Canvas";
import { PagesPanel } from "../PagesPanel";

type LoadState = { status: "loading" } | { status: "ready"; snapshot: WorkspaceSnapshot } | { status: "failed"; message: string };

export function App() {
  const [state, setState] = useState<LoadState>({ status: "loading" });
  /** The chosen page path, or `null` for All pages. */
  const [selectedPage, setSelectedPage] = useState<string | null>(null);
  const [focusedScreen, setFocusedScreen] = useState<string | null>(null);
  /** The first request fits the screens once they are sized. Every page or screen choice makes a new one. */
  const [viewRequest, setViewRequest] = useState<ViewRequest>({ id: 0, kind: "fit" });
  const [panelOpen, setPanelOpen] = useState(true);
  const revision = useDesignRevision();

  useEffect(() => {
    let current = true;
    loadSnapshot().then(
      (snapshot) => current && setState({ status: "ready", snapshot }),
      (error: unknown) =>
        current && setState({ status: "failed", message: error instanceof Error ? error.message : String(error) }),
    );
    return () => {
      current = false;
    };
  }, []);

  const snapshot = state.status === "ready" ? state.snapshot : undefined;
  const shownScreens = useMemo(
    () => snapshot?.screens.filter((screen) => selectedPage === null || isInPage(screen.page, selectedPage)) ?? [],
    [snapshot, selectedPage],
  );

  const selectPage = (page: string | null): void => {
    setSelectedPage(page);
    setFocusedScreen(null);
    setViewRequest((previous) => ({ id: previous.id + 1, kind: "fit" }));
  };
  const focusScreen = (screen: ScreenRecord): void => {
    // A screen outside the chosen page shows with its own page.
    if (selectedPage !== null && !isInPage(screen.page, selectedPage)) setSelectedPage(screen.page);
    setFocusedScreen(screen.path);
    setViewRequest((previous) => ({ id: previous.id + 1, kind: "focus", path: screen.path }));
  };
  const clearFocus = useCallback(() => setFocusedScreen(null), []);

  return (
    <div className="surface">
      {snapshot && (
        <PagesPanel
          snapshot={snapshot}
          revision={revision}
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
        revision={revision}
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

function canvasMessage(state: LoadState, shownScreens: readonly ScreenRecord[]): CanvasMessage | undefined {
  if (state.status === "failed") return { title: state.message, alert: true };
  if (state.status !== "ready" || shownScreens.length > 0) return undefined;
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
