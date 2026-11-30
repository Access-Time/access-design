import { isInPage, rootPagePath } from "@access-design/shared/pages";
import type { DesignFolderData, ScreenRecord } from "@access-design/shared/snapshot";
import type { ViewRequest } from "../Canvas";

export interface StudioState {
  data?: DesignFolderData;
  /**
   * Why there is no data to show: the entry document has no valid data, or
   * the local process could not read the design folder.
   */
  loadError?: string;
  /** The chosen page path, or `null` for All pages. */
  selectedPage: string | null;
  focusedScreen: string | null;
  /** The first request fits the screens once they are sized. Only user choices, and a removed page, make a new one. */
  viewRequest: ViewRequest;
}

export type StudioAction =
  /** With `readError`, the local process could not read the folder, and `data` is not current. */
  | { type: "dataLoaded"; data: DesignFolderData; readError?: string }
  | { type: "selectPage"; page: string | null }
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
      const outside = state.selectedPage !== null && !isInPage(screen.page, state.selectedPage);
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
  const pageRemoved = state.selectedPage !== null && !hasPage(data, state.selectedPage);
  const focusRemoved =
    state.focusedScreen !== null && !data.screens.some((screen) => screen.path === state.focusedScreen);
  if (data === state.data && state.loadError === undefined && !pageRemoved && !focusRemoved) return state;
  return {
    data,
    selectedPage: pageRemoved ? null : state.selectedPage,
    focusedScreen: focusRemoved ? null : state.focusedScreen,
    viewRequest: pageRemoved ? nextRequest(state, "fit") : state.viewRequest,
  };
}

function nextRequest(state: StudioState, kind: "fit"): ViewRequest {
  return { id: state.viewRequest.id + 1, kind };
}

/** The root page exists while it has screens. Other pages exist while their folder does. */
function hasPage(data: DesignFolderData, page: string): boolean {
  if (page === rootPagePath) return data.screens.some((screen) => screen.page === rootPagePath);
  return data.pages.some((record) => record.path === page);
}

/** Both come from JSON with the same key order, so equal text means equal data. */
function sameData(a: DesignFolderData, b: DesignFolderData): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
