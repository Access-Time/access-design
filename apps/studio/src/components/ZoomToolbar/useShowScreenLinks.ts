import { useState } from "react";
import { openLocalStorage } from "../../lib/preferenceStorage";
import { readShowScreenLinks, saveShowScreenLinks } from "./showScreenLinks";

/**
 * Connects the "Show links" choice to browser storage under `storageKey`.
 * Without a key, or when the storage fails, the choice lasts only for this visit.
 */
export function useShowScreenLinks(storageKey: string | undefined) {
  const [showScreenLinks, setShowScreenLinks] = useState(
    () => storageKey !== undefined && readShowScreenLinks(openLocalStorage, storageKey),
  );
  const toggleShowScreenLinks = (): void => {
    const next = !showScreenLinks;
    setShowScreenLinks(next);
    if (storageKey !== undefined) saveShowScreenLinks(openLocalStorage, storageKey, next);
  };
  return { showScreenLinks, toggleShowScreenLinks };
}
