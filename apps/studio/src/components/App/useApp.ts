import { useCallback, useEffect, useMemo, useReducer, useState } from "react";
import type { ScreenRecord } from "@access-design/shared/snapshot";
import type { ScreenLink } from "../../rendering";
import { studioReducer } from "./studioState";
import { shownScreens, canvasMessage, startStudio } from "./appModel";
import { readDesignSource } from "./designSource";
import { escapeClearsFocus } from "./escapeKey";
import { locationUpdate, readStudioLocation } from "./studioLocation";

export function useApp() {
  const [source] = useState(() => readDesignSource(document));
  const { changes, files, capabilities } = source;
  const { locationSync, showAllScreens } = capabilities;
  const [state, dispatch] = useReducer(studioReducer, undefined, () => startStudio(source, window.location.hash));
  const [panelOpen, setPanelOpen] = useState(true);

  useEffect(() => source.follow(), [source]);
  useEffect(() => changes.subscribe(() => dispatch({ type: "dataLoaded", data: changes.data(), readError: changes.readError() })), [changes]);

  const { data, selectedPage, focusedScreen, viewRequest } = state;
  const screens = useMemo(() => shownScreens({ data, selectedPage }, showAllScreens), [data, selectedPage, showAllScreens]);

  useEffect(() => {
    if (!locationSync) return;
    const update = locationUpdate(window.location, state);
    if (update?.method === "push") window.history.pushState(window.history.state, "", update.url);
    if (update?.method === "replace") window.history.replaceState(window.history.state, "", update.url);
  }, [state, locationSync]);

  useEffect(() => {
    if (!locationSync) return;
    const onUrlChange = (): void => dispatch({ type: "openLocation", location: readStudioLocation(window.location.hash) });
    window.addEventListener("popstate", onUrlChange);
    window.addEventListener("hashchange", onUrlChange);
    return () => {
      window.removeEventListener("popstate", onUrlChange);
      window.removeEventListener("hashchange", onUrlChange);
    };
  }, [locationSync]);

  const selectPage = (page: string | null): void => dispatch({ type: "selectPage", page });
  const focusScreen = (screen: ScreenRecord): void => dispatch({ type: "focusScreen", screen });
  const clearFocus = useCallback(() => dispatch({ type: "clearFocus" }), []);
  const followScreenLink = (link: ScreenLink): void => dispatch({ type: "followScreenLink", link });

  // Listen on the document so Escape works wherever keyboard focus is, such as
  // on a Pages panel button right after a screen is chosen.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      if (escapeClearsFocus(event)) clearFocus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [clearFocus]);

  return {
    data,
    embeddedLayout: capabilities.embeddedLayout,
    selectedPage,
    focusedScreen,
    viewRequest,
    panelOpen,
    // In the embedded layout the canvas sits beside the panel, so the view leaves no room for it.
    panelOverCanvas: panelOpen && !capabilities.embeddedLayout,
    screenListsKey: capabilities.screenListsKey,
    changes,
    files,
    screens,
    selectPage,
    showAllScreens: showAllScreens ? () => selectPage(null) : undefined,
    focusScreen,
    clearFocus,
    followScreenLink,
    togglePanel: () => setPanelOpen((open) => !open),
    message: canvasMessage(state, screens),
  };
}
