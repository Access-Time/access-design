import { isInPage } from "@access-design/shared/pages";
import type { DesignFolderData, ScreenRecord } from "@access-design/shared/snapshot";
import type { ViewRequest } from "../Canvas";
import { navigationPages } from "../../lib/navigationPages";

export interface StudioState {
  data?: DesignFolderData;
  /**
   * Why there is no data to show: the entry document has no valid data, or
   * the local process could not read the design folder.
   */
  loadError?: string;
  /** The shown page path. `null` until the data has a page, and while it has none. */
  selectedPage: string | null;
  focusedScreen: string | null;
  /**
   * The first request fits the screens once they are sized. Only user choices,
   * and a page selected because the shown one was removed or none existed, make a new one.
   */
  viewRequest: ViewRequest;
}

export type StudioAction =
  /** With `readError`, the local process could not read the folder, and `data` is not current. */
  | { type: "dataLoaded"; data: DesignFolderData; readError?: string }
  | { type: "selectPage"; page: string }
  | { type: "focusScreen"; screen: ScreenRecord }
  | { type: "clearFocus" };

export const initialStudioState: StudioState = {
  selectedPage: null,
  focusedScreen: null,
  viewRequest: { id: 0, kind: "fit" },
};

export function studioReducer(state: StudioState, action: StudioAction): StudioState {
  switch (action.type) {
    case "dataLoaded":
      if (action.readError === undefined) return applyData(state, action.data);
      // Keep the data that is shown. The error shows only while there is none.
      return state.data ? state : { ...state, loadError: action.readError };
    case "selectPage":
      return { ...state, selectedPage: action.page, focusedScreen: null, viewRequest: nextRequest(state, "fit") };
    case "focusScreen": {
      const { screen } = action;
      // A screen outside the chosen page shows with its own page.
      const outside = state.selectedPage === null || !isInPage(screen.page, state.selectedPage);
      return {
        ...state,
        selectedPage: outside ? screen.page : state.selectedPage,
        focusedScreen: screen.path,
        viewRequest: { id: state.viewRequest.id + 1, kind: "focus", path: screen.path },
      };
    }
    case "clearFocus":
      return state.focusedScreen === null ? state : { ...state, focusedScreen: null };
  }
}

/** Preserve data identity when unchanged to avoid rerendering every screen. */
function applyData(state: StudioState, loaded: DesignFolderData): StudioState {
  const data = state.data && sameData(state.data, loaded) ? state.data : loaded;
  const selectedPage = pageToShow(data, state.selectedPage);
  const pageChanged = selectedPage !== state.selectedPage;
  const focusRemoved =
    state.focusedScreen !== null && !data.screens.some((screen) => screen.path === state.focusedScreen);
  if (data === state.data && state.loadError === undefined && !pageChanged && !focusRemoved) return state;
  return {
    data,
    selectedPage,
    focusedScreen: focusRemoved ? null : state.focusedScreen,
    // The first data keeps the initial request, which fits once the screens are sized.
    viewRequest: pageChanged && state.data ? nextRequest(state, "fit") : state.viewRequest,
  };
}

/** Keeps the selected page while it exists. Otherwise selects the first page in navigation order, if any. */
function pageToShow(data: DesignFolderData, selected: string | null): string | null {
  const pages = navigationPages(data);
  if (selected !== null && pages.includes(selected)) return selected;
  return pages[0] ?? null;
}

function nextRequest(state: StudioState, kind: "fit"): ViewRequest {
  return { id: state.viewRequest.id + 1, kind };
}

/** Both come from JSON with the same key order, so equal text means equal data. */
function sameData(a: DesignFolderData, b: DesignFolderData): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
