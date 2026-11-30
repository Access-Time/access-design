import { isInPage } from "@access-design/shared/pages";
import { designFolderSnapshotPath, type DesignFolderSnapshot, type ScreenRecord } from "@access-design/shared/snapshot";
import { isDesignFolderSnapshot } from "../../lib/designFolderSnapshot";
import { staticCanvasData } from "../../lib/staticCanvas";
import type { CanvasMessage } from "../Canvas";
import type { StudioState } from "./studioState";

export function shownScreens(state: StudioState): ScreenRecord[] {
  return state.snapshot?.screens.filter((screen) => state.selectedPage === null || isInPage(screen.page, state.selectedPage)) ?? [];
}

export function canvasMessage(state: StudioState, shownScreens: readonly ScreenRecord[]): CanvasMessage | undefined {
  if (!state.snapshot) return state.loadError === undefined ? undefined : { title: state.loadError, alert: true };
  if (shownScreens.length > 0) return undefined;
  if (state.snapshot.screens.length === 0) {
    return { title: "No HTML screens found.", detail: "Add an HTML file to the screens folder to see it here." };
  }
  return { title: "No screens on this page.", detail: "Add an HTML file to this folder to see it here." };
}

export async function loadSnapshot(): Promise<DesignFolderSnapshot> {
  const data = staticCanvasData();
  if (data) return data;
  const response = await fetch(designFolderSnapshotPath.slice(1), { cache: "no-store" });
  if (!response.ok) throw new Error(`Could not read the design folder: HTTP ${response.status}`);
  const snapshot: unknown = await response.json();
  if (!isDesignFolderSnapshot(snapshot)) throw new Error("The local process sent an unexpected design folder snapshot.");
  return snapshot;
}
