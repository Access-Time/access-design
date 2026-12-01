import { useCallback, useEffect, useMemo, useReducer, useState } from "react";
import type { ScreenRecord } from "@access-design/shared/snapshot";
import { useDesignChanges } from "../../hooks/useDesignChanges";
import { studioReducer } from "./studioState";
import { shownScreens, canvasMessage, startStudio } from "./appModel";
import { escapeClearsFocus } from "./escapeKey";

export function useApp() {
  const [start] = useState(() => startStudio(document));
  const [state, dispatch] = useReducer(studioReducer, start.state);
  const [panelOpen, setPanelOpen] = useState(true);
  const feed = useDesignChanges(start.data);

  useEffect(() => feed.subscribe(() => dispatch({ type: "dataLoaded", data: feed.data(), readError: feed.readError() })), [feed]);

  const { data, selectedPage, focusedScreen, viewRequest } = state;
  const screens = useMemo(() => shownScreens(state), [data, selectedPage]);

  const selectPage = (page: string): void => dispatch({ type: "selectPage", page });
  const focusScreen = (screen: ScreenRecord): void => dispatch({ type: "focusScreen", screen });
  const clearFocus = useCallback(() => dispatch({ type: "clearFocus" }), []);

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
    selectedPage,
    focusedScreen,
    viewRequest,
    panelOpen,
    screenListsKey: start.screenListsKey,
    feed,
    screens,
    selectPage,
    focusScreen,
    clearFocus,
    togglePanel: () => setPanelOpen((open) => !open),
    message: canvasMessage(state, screens),
  };
}
