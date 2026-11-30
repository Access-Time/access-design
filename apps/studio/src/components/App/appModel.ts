import { isInPage } from "@access-design/shared/pages";
import { designFolderSnapshotPath, type DesignFolderSnapshot, type ScreenRecord } from "@access-design/shared/snapshot";
import type { CanvasMessage } from "../Canvas";
import type { StudioState } from "./studioState";

export function shownScreens(state: StudioState): ScreenRecord[] {
  const { snapshot, selectedPage } = state;
  if (!snapshot || selectedPage === null) return [];
  return snapshot.screens.filter((screen) => isInPage(screen.page, selectedPage));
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
  const response = await fetch(designFolderSnapshotPath.slice(1), { cache: "no-store" });
  if (!response.ok) throw new Error(`Could not read the design folder: HTTP ${response.status}`);
  const data: unknown = await response.json();
  if (!isDesignFolderSnapshot(data)) throw new Error("The local process sent an unexpected design folder snapshot.");
  return data;
}

function isDesignFolderSnapshot(value: unknown): value is DesignFolderSnapshot {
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
