import { isInPage } from "@access-design/shared/pages";
import type { ScreenRecord } from "@access-design/shared/snapshot";
import type { CanvasMessage, PanelSpace } from "../Canvas";
import type { DesignSource } from "./designSource";
import { readStudioLocation } from "./studioLocation";
import { initialStudioState, studioReducer, type StudioState } from "./studioState";

export function shownScreens(state: Pick<StudioState, "data" | "selectedPage">, showAll = false): ScreenRecord[] {
  const { data, selectedPage } = state;
  if (!data) return [];
  if (selectedPage === null) return showAll ? data.screens : [];
  return data.screens.filter((screen) => isInPage(screen.page, selectedPage));
}

/** The space the Pages panel takes over the canvas. An export has a wider panel in a narrow embed. */
export function panelSpace(panelOpen: boolean, embeddedLayout: boolean): PanelSpace {
  if (!panelOpen) return "none";
  return embeddedLayout ? "embedded" : "studio";
}

export function canvasMessage(state: StudioState, shownScreens: readonly ScreenRecord[]): CanvasMessage | undefined {
  if (!state.data) return state.loadError === undefined ? undefined : { title: state.loadError, alert: true };
  if (state.screenLinkMessage !== undefined) return { title: state.screenLinkMessage };
  if (shownScreens.length > 0) return undefined;
  if (state.data.screens.length === 0) {
    return { title: "No HTML screens found.", detail: "Add an HTML file to the screens folder to see it here." };
  }
  return { title: "No screens on this page.", detail: "Add an HTML file to this folder to see it here." };
}

/**
 * Studio starts from the data of the design source. A source with location
 * sync starts on the page and screen that the URL hash names. A source that
 * shows all screens starts with every screen in Fit. A source without valid
 * data, or a folder that the local process could not read, shows its error.
 */
export function startStudio(source: DesignSource, hash: string): StudioState {
  if (source.loadError !== undefined) return { ...initialStudioState, loadError: source.loadError };
  const { changes, capabilities } = source;
  const data = changes.data();
  // Only an export shows all screens, and its fixed feed never has a read error, so the read error is not passed on here.
  const loaded = capabilities.showAllScreens
    ? { ...initialStudioState, data }
    : studioReducer(initialStudioState, { type: "dataLoaded", data, readError: changes.readError() });
  if (!capabilities.locationSync) return loaded;
  return studioReducer(loaded, { type: "openLocation", location: readStudioLocation(hash) });
}
