import type { EntryDocumentData } from "@access-design/shared/entryDocument";
import { comparePaths, isInPage, pageTitle } from "@access-design/shared/pages";
import type { ScreenRecord } from "@access-design/shared/snapshot";
import { readEntryDocumentData } from "../../lib/entryDocumentData";
import type { CanvasMessage } from "../Canvas";
import { screenListsKey } from "../PagesPanel";
import { readStudioLocation } from "./studioLocation";
import { initialStudioState, studioReducer, type StudioState } from "./studioState";

export function shownScreens(state: Pick<StudioState, "data" | "selectedPage">, showAll = false): ScreenRecord[] {
  const { data, selectedPage } = state;
  if (!data) return [];
  if (selectedPage === null) return showAll ? data.screens : [];
  return data.screens.filter((screen) => isInPage(screen.page, selectedPage));
}

/** Page choices in a compact export, including only pages represented in the export. */
export function exportedPageLinks(screens: readonly ScreenRecord[]) {
  const paths = [...new Set(screens.map((screen) => screen.page))].sort(comparePaths);
  return [
    { path: null, title: "All screens" },
    ...paths.map((path) => ({ path, title: pageTitle(path) })),
  ];
}

export function canvasMessage(state: StudioState, shownScreens: readonly ScreenRecord[]): CanvasMessage | undefined {
  if (!state.data) return state.loadError === undefined ? undefined : { title: state.loadError, alert: true };
  if (shownScreens.length > 0) return undefined;
  if (state.data.screens.length === 0) {
    return { title: "No HTML screens found.", detail: "Add an HTML file to the screens folder to see it here." };
  }
  return { title: "No screens on this page.", detail: "Add an HTML file to this folder to see it here." };
}

export interface StudioStart {
  data: EntryDocumentData;
  state: StudioState;
  /** Where the Pages panel stores collapsed screen lists for this design folder. */
  screenListsKey: string;
}

/**
 * Studio starts from the data of the entry document, on the page and screen
 * that the URL hash names. Data that cannot be read, or a folder that the
 * local process could not read, shows its error.
 */
export function startStudio(page: Document): StudioStart {
  try {
    const data = readEntryDocumentData(page);
    if (data.embeddedFiles) {
      return { data, state: { ...initialStudioState, data }, screenListsKey: "" };
    }
    const loaded = { type: "dataLoaded", data: { pages: data.pages, screens: data.screens }, readError: data.live?.readError } as const;
    const location = { type: "openLocation", location: readStudioLocation(page.location.hash) } as const;
    return {
      data,
      state: studioReducer(studioReducer(initialStudioState, loaded), location),
      screenListsKey: screenListsKey(data.designFolderId, page.location.pathname),
    };
  } catch (error) {
    const loadError = error instanceof Error ? error.message : String(error);
    return {
      data: { pages: [], screens: [] },
      state: { ...initialStudioState, loadError },
      screenListsKey: screenListsKey(undefined, page.location.pathname),
    };
  }
}
