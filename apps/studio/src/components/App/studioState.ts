import { isInPage } from "@access-design/shared/pages";
import type { DesignFolderData, ScreenRecord } from "@access-design/shared/snapshot";
import type { ViewRequest } from "../Canvas";
import { navigationPages } from "../../lib/navigationPages";
/**
 * The page and screen that a Studio URL names. `null` means the URL does not name one.
 */
export interface StudioLocation {
  page: string | null;
  screen: string | null;
}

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
  /**
   * How the URL change for the latest transition enters browser history. Page
   * and screen choices, and clearing the focus, add an entry; every other
   * transition replaces the current one.
   */
  historyEntry: "push" | "replace";
  /** A location opened before there was data. The first data shows it. */
  pendingLocation?: StudioLocation;
}

export type StudioAction =
  /** With `readError`, the local process could not read the folder, and `data` is not current. */
  | { type: "dataLoaded"; data: DesignFolderData; readError?: string }
  | { type: "selectPage"; page: string | null }
  | { type: "focusScreen"; screen: ScreenRecord }
  | { type: "clearFocus" }
  /** Show what a URL names, such as a shared link or a Back or Forward step. */
  | { type: "openLocation"; location: StudioLocation };

export const initialStudioState: StudioState = {
  selectedPage: null,
  focusedScreen: null,
  viewRequest: { id: 0, kind: "fit" },
  historyEntry: "replace",
};

export function studioReducer(state: StudioState, action: StudioAction): StudioState {
  switch (action.type) {
    case "dataLoaded":
      if (action.readError === undefined) return applyData(state, action.data);
      // Keep the data that is shown. The error shows only while there is none.
      return state.data ? state : { ...state, loadError: action.readError, historyEntry: "replace" };
    case "selectPage":
      return { ...state, selectedPage: action.page, focusedScreen: null, viewRequest: fitRequest(state), historyEntry: "push" };
    case "focusScreen":
      return { ...showScreen(state, action.screen, state.selectedPage), historyEntry: "push" };
    case "clearFocus":
      return state.focusedScreen === null ? state : { ...state, focusedScreen: null, historyEntry: "push" };
    case "openLocation":
      return openLocation(state, action.location);
  }
}

/** A screen shows with the preferred page when that page holds it, otherwise with its own page. */
function showScreen(state: StudioState, screen: ScreenRecord, preferredPage: string | null): StudioState {
  const holds = preferredPage !== null && isInPage(screen.page, preferredPage);
  return {
    ...state,
    selectedPage: holds ? preferredPage : screen.page,
    focusedScreen: screen.path,
    viewRequest: { id: state.viewRequest.id + 1, kind: "focus", path: screen.path },
  };
}

/**
 * Shows a known screen, else a known page, else the first page. Before there is
 * data, the location waits for the first data. Always a new state, so that the
 * URL is rewritten when it names something that is not shown.
 */
function openLocation(state: StudioState, location: StudioLocation): StudioState {
  const { data } = state;
  if (!data) return { ...state, pendingLocation: location, historyEntry: "replace" };
  const shown = { ...state, historyEntry: "replace" as const };
  const screen = data.screens.find((candidate) => candidate.path === location.screen);
  if (screen) {
    if (screen.path === state.focusedScreen && showScreen(state, screen, location.page).selectedPage === state.selectedPage) return shown;
    return showScreen(shown, screen, location.page);
  }
  const page = pageToShow(data, location.page);
  if (page === state.selectedPage && state.focusedScreen === null) return shown;
  return { ...shown, selectedPage: page, focusedScreen: null, viewRequest: fitRequest(state) };
}

/** Preserve data identity when unchanged to avoid rerendering every screen. */
function applyData(state: StudioState, loaded: DesignFolderData): StudioState {
  const data = state.data && sameData(state.data, loaded) ? state.data : loaded;
  const selectedPage = pageToShow(data, state.selectedPage);
  const pageChanged = selectedPage !== state.selectedPage;
  const focusRemoved =
    state.focusedScreen !== null && !data.screens.some((screen) => screen.path === state.focusedScreen);
  if (data === state.data && state.loadError === undefined && !pageChanged && !focusRemoved) return state;
  const applied: StudioState = {
    data,
    selectedPage,
    focusedScreen: focusRemoved ? null : state.focusedScreen,
    // The first data keeps the initial request, which fits once the screens are sized.
    viewRequest: pageChanged && state.data ? fitRequest(state) : state.viewRequest,
    historyEntry: "replace",
  };
  return state.pendingLocation ? openLocation(applied, state.pendingLocation) : applied;
}

/** Keeps the selected page while it exists. Otherwise selects the first page in navigation order, if any. */
function pageToShow(data: DesignFolderData, selected: string | null): string | null {
  const pages = navigationPages(data);
  if (selected !== null && pages.includes(selected)) return selected;
  return pages[0] ?? null;
}

function fitRequest(state: StudioState): ViewRequest {
  return { id: state.viewRequest.id + 1, kind: "fit" };
}

/** Both come from JSON with the same key order, so equal text means equal data. */
function sameData(a: DesignFolderData, b: DesignFolderData): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
