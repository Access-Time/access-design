import { isInPage } from "@access-design/shared/pages";
import { resolveScreenLink } from "@access-design/shared/screenLinks";
import type { DesignFolderData, ScreenRecord } from "@access-design/shared/snapshot";
import type { ViewRequest } from "../Canvas";
import { knownScreenPaths } from "../../lib/knownScreenPaths";
import { navigationPages } from "../../lib/navigationPages";

/** The canvas message after a reviewer follows a screen link whose target is not available. */
export const unavailableScreenLinkMessage = "The linked screen is not available.";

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
  /** Set when a followed screen link was not available. The next navigation clears it. */
  screenLinkMessage?: string;
}

export type StudioAction =
  /** With `readError`, the local process could not read the folder, and `data` is not current. */
  | { type: "dataLoaded"; data: DesignFolderData; readError?: string }
  | { type: "selectPage"; page: string | null }
  | { type: "focusScreen"; screen: ScreenRecord }
  | { type: "clearFocus" }
  /** Follow the screen link with the raw `value` in the screen at the `source` path. */
  | { type: "followScreenLink"; source: string; value: string }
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
      return { ...withoutMessage(state), selectedPage: action.page, focusedScreen: null, viewRequest: fitRequest(state), historyEntry: "push" };
    case "focusScreen":
      return { ...showScreen(withoutMessage(state), action.screen, state.selectedPage), historyEntry: "push" };
    case "followScreenLink":
      return followScreenLink(state, action.source, action.value);
    case "clearFocus":
      // With nothing focused, a press on the canvas is not a navigation, so the message stays.
      if (state.focusedScreen === null) return state;
      return { ...withoutMessage(state), focusedScreen: null, historyEntry: "push" };
    case "openLocation":
      return openLocation(withoutMessage(state), action.location);
  }
}

/**
 * An available target shows as a screen choice does. An unavailable one keeps
 * the view, the focus, and the history, and sets the message.
 */
function followScreenLink(state: StudioState, source: string, value: string): StudioState {
  if (!state.data) return state;
  const target = resolveScreenLink(source, value, knownScreenPaths(state.data));
  const screen = target.kind === "screen" ? state.data.screens.find((candidate) => candidate.path === target.path) : undefined;
  if (!screen) return { ...state, historyEntry: "replace", screenLinkMessage: unavailableScreenLinkMessage };
  return { ...showScreen(withoutMessage(state), screen, state.selectedPage), historyEntry: "push" };
}

function withoutMessage(state: StudioState): StudioState {
  if (state.screenLinkMessage === undefined) return state;
  const { screenLinkMessage: _cleared, ...rest } = state;
  return rest;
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
    // A page that Studio changes is a navigation, so it clears the message.
    ...(!pageChanged && state.screenLinkMessage !== undefined && { screenLinkMessage: state.screenLinkMessage }),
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
