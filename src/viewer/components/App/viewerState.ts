import { isInPage, rootPagePath } from "../../../design/pages";
import type { ScreenRecord, WorkspaceSnapshot } from "../../../design/snapshot";
import type { ViewRequest } from "../Canvas";

/** What the viewer shows, apart from the view itself, which the canvas owns. */
export interface ViewerState {
  /** The newest snapshot that was read. Undefined until the first read succeeds. */
  snapshot?: WorkspaceSnapshot;
  /** Why the first read failed. A failed later read keeps the shown snapshot. */
  loadError?: string;
  /** The chosen page path, or `null` for All pages. */
  selectedPage: string | null;
  focusedScreen: string | null;
  /** The first request fits the screens once they are sized. Only user choices, and a removed page, make a new one. */
  viewRequest: ViewRequest;
}

export type ViewerAction =
  | { type: "snapshotLoaded"; snapshot: WorkspaceSnapshot }
  | { type: "snapshotFailed"; message: string }
  | { type: "selectPage"; page: string | null }
  | { type: "focusScreen"; screen: ScreenRecord }
  | { type: "clearFocus" };

export const initialViewerState: ViewerState = {
  selectedPage: null,
  focusedScreen: null,
  viewRequest: { id: 0, kind: "fit" },
};

export function viewerReducer(state: ViewerState, action: ViewerAction): ViewerState {
  switch (action.type) {
    case "snapshotLoaded":
      return applySnapshot(state, action.snapshot);
    case "snapshotFailed":
      // A read can fail while files are being written. Keep what is shown; the next change reads again.
      return state.snapshot ? state : { ...state, loadError: action.message };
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

/**
 * Applies a new snapshot without changing the view, with two exceptions taken
 * from the prototype: a removed chosen page returns to All pages and fits, and
 * a removed focused screen loses focus without a view change. An unchanged
 * snapshot keeps its identity, so nothing renders again.
 */
function applySnapshot(state: ViewerState, loaded: WorkspaceSnapshot): ViewerState {
  const snapshot = state.snapshot && sameSnapshot(state.snapshot, loaded) ? state.snapshot : loaded;
  const pageRemoved = state.selectedPage !== null && !hasPage(snapshot, state.selectedPage);
  const focusRemoved =
    state.focusedScreen !== null && !snapshot.screens.some((screen) => screen.path === state.focusedScreen);
  if (snapshot === state.snapshot && state.loadError === undefined && !pageRemoved && !focusRemoved) return state;
  return {
    snapshot,
    selectedPage: pageRemoved ? null : state.selectedPage,
    focusedScreen: focusRemoved ? null : state.focusedScreen,
    viewRequest: pageRemoved ? nextRequest(state, "fit") : state.viewRequest,
  };
}

function nextRequest(state: ViewerState, kind: "fit"): ViewRequest {
  return { id: state.viewRequest.id + 1, kind };
}

/** The root page exists while it has screens. Other pages exist while their folder does. */
function hasPage(snapshot: WorkspaceSnapshot, page: string): boolean {
  if (page === rootPagePath) return snapshot.screens.some((screen) => screen.page === rootPagePath);
  return snapshot.pages.some((record) => record.path === page);
}

function sameSnapshot(a: WorkspaceSnapshot, b: WorkspaceSnapshot): boolean {
  return (
    a.pages.length === b.pages.length &&
    a.screens.length === b.screens.length &&
    a.pages.every((page, index) => page.path === b.pages[index]?.path) &&
    a.screens.every((screen, index) => screen.path === b.screens[index]?.path && screen.page === b.screens[index]?.page)
  );
}
