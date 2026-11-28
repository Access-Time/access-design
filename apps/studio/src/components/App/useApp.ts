import { useCallback, useEffect, useMemo, useReducer, useState } from "react";
import type { ScreenRecord } from "@access-design/shared/snapshot";
import { useDesignChanges } from "../../hooks/useDesignChanges";
import { initialStudioState, studioReducer } from "./studioState";
import { shownScreens, canvasMessage, loadSnapshot } from "./appModel";
import { watchSnapshot } from "./watchSnapshot";
import { escapeClearsFocus } from "./escapeKey";

export function useApp() {
  const [state, dispatch] = useReducer(studioReducer, initialStudioState);
  const [panelOpen, setPanelOpen] = useState(true);
  const { connected, feed } = useDesignChanges();

  // Read the folder only once the change stream is open, so no change is missed.
  useEffect(() => {
    if (!connected) return;
    return watchSnapshot(feed, dispatch, loadSnapshot);
  }, [connected, feed]);

  const { snapshot, selectedPage, focusedScreen, viewRequest } = state;
  const screens = useMemo(() => shownScreens(state), [snapshot, selectedPage]);

  const selectPage = (page: string | null): void => dispatch({ type: "selectPage", page });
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
    snapshot,
    selectedPage,
    focusedScreen,
    viewRequest,
    panelOpen,
    feed,
    screens,
    selectPage,
    focusScreen,
    clearFocus,
    togglePanel: () => setPanelOpen((open) => !open),
    message: canvasMessage(state, screens),
  };
}
