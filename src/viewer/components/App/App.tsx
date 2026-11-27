import { useEffect, useState } from "react";
import { workspaceSnapshotPath, type WorkspaceSnapshot } from "../../../design/snapshot";
import { useDesignRevision } from "../../hooks/useDesignRevision";
import { ScreenFrame } from "../ScreenFrame";

type LoadState = { status: "loading" } | { status: "ready"; snapshot: WorkspaceSnapshot } | { status: "failed"; message: string };

export function App() {
  const [state, setState] = useState<LoadState>({ status: "loading" });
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

  return (
    <main className="canvas" aria-label="Canvas">
      {state.status === "failed" && (
        <p className="canvas-message" role="alert">
          {state.message}
        </p>
      )}
      {state.status === "ready" && state.snapshot.screens.length === 0 && (
        <p className="canvas-message">No HTML screens found in the screens folder.</p>
      )}
      {state.status === "ready" &&
        state.snapshot.screens.map((screen) => <ScreenFrame key={screen.path} path={screen.path} revision={revision} />)}
    </main>
  );
}

async function loadSnapshot(): Promise<WorkspaceSnapshot> {
  const response = await fetch(workspaceSnapshotPath.slice(1), { cache: "no-store" });
  if (!response.ok) throw new Error(`Could not read the design folder: HTTP ${response.status}`);
  const data: unknown = await response.json();
  if (!isWorkspaceSnapshot(data)) throw new Error("The local process sent an unexpected workspace snapshot.");
  return data;
}

function isWorkspaceSnapshot(value: unknown): value is WorkspaceSnapshot {
  if (typeof value !== "object" || value === null || !("screens" in value) || !Array.isArray(value.screens)) return false;
  return value.screens.every(
    (screen: unknown) => typeof screen === "object" && screen !== null && "path" in screen && typeof screen.path === "string",
  );
}
