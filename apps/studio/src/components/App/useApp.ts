import { useCallback, useEffect, useMemo, useReducer, useState } from "react";
import type { ScreenRecord } from "@access-design/shared/snapshot";
import { useDesignChanges } from "../../hooks/useDesignChanges";
import { embeddedDesignFiles, servedDesignFiles, type ScreenLink } from "../../rendering";
import { studioReducer } from "./studioState";
import { shownScreens, canvasMessage, startStudio } from "./appModel";
import { escapeClearsFocus } from "./escapeKey";
import { locationUpdate, readStudioLocation } from "./studioLocation";

export function useApp() {
  const [start] = useState(() => startStudio(document));
  const [state, dispatch] = useReducer(studioReducer, start.state);
  const embedded = start.data.embeddedFiles !== undefined;
  const [panelOpen, setPanelOpen] = useState(true);
  const feed = useDesignChanges(start.data);
  const [files] = useState(() => (feed.embeddedFiles ? embeddedDesignFiles(feed.embeddedFiles) : servedDesignFiles(feed.versionOf)));

  useEffect(() => feed.subscribe(() => dispatch({ type: "dataLoaded", data: feed.data(), readError: feed.readError() })), [feed]);

  const { data, selectedPage, focusedScreen, viewRequest } = state;
  const screens = useMemo(() => shownScreens({ data, selectedPage }, embedded), [data, selectedPage, embedded]);

  useEffect(() => {
    if (embedded) return;
    const update = locationUpdate(window.location, state);
    if (update?.method === "push") window.history.pushState(window.history.state, "", update.url);
    if (update?.method === "replace") window.history.replaceState(window.history.state, "", update.url);
  }, [state, embedded]);

  useEffect(() => {
    if (embedded) return;
    const onUrlChange = (): void => dispatch({ type: "openLocation", location: readStudioLocation(window.location.hash) });
    window.addEventListener("popstate", onUrlChange);
    window.addEventListener("hashchange", onUrlChange);
    return () => {
      window.removeEventListener("popstate", onUrlChange);
      window.removeEventListener("hashchange", onUrlChange);
    };
  }, [embedded]);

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
    embedded,
    selectedPage,
    focusedScreen,
    viewRequest,
    panelOpen,
    screenListsKey: start.screenListsKey,
    feed,
    files,
    screens,
    selectPage,
    showAllScreens: () => selectPage(null),
    focusScreen,
    clearFocus,
    followScreenLink,
    togglePanel: () => setPanelOpen((open) => !open),
    message: canvasMessage(state, screens),
  };
}
