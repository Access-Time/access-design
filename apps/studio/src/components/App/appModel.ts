import type { EntryDocumentData } from "@access-design/shared/entryDocument";
import { isInPage } from "@access-design/shared/pages";
import type { ScreenRecord } from "@access-design/shared/snapshot";
import { readEntryDocumentData } from "../../lib/entryDocumentData";
import type { CanvasMessage } from "../Canvas";
import { initialStudioState, type StudioState } from "./studioState";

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

export interface StudioStart {
  data: EntryDocumentData;
  state: StudioState;
}

/** Studio starts from the data of the entry document. Data that cannot be read shows its error over an empty folder. */
export function startStudio(page: Document): StudioStart {
  try {
    const data = readEntryDocumentData(page);
    return { data, state: { ...initialStudioState, snapshot: { pages: data.pages, screens: data.screens } } };
  } catch (error) {
    const loadError = error instanceof Error ? error.message : String(error);
    return { data: { pages: [], screens: [] }, state: { ...initialStudioState, loadError } };
  }
}
