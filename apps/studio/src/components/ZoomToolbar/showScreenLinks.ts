import { designFolderKey, type OpenStorage } from "../../lib/preferenceStorage";

const keyPrefix = "access-design:show-screen-links:v1:";
const storedOn = "true";

/** Names the stored "Show links" choice of one design folder. */
export function showScreenLinksKey(designFolderId: string | undefined, pathname: string): string {
  return designFolderKey(keyPrefix, designFolderId, pathname);
}

/** Reads the "Show links" choice. Missing, invalid, or unavailable storage gives off. */
export function readShowScreenLinks(openStorage: OpenStorage, key: string): boolean {
  try {
    return openStorage().getItem(key) === storedOn;
  } catch {
    return false;
  }
}

/**
 * Stores the "Show links" choice. Off is the default, so it removes the value.
 * Returns `false` when the storage is unavailable; the choice then lasts only for this visit.
 */
export function saveShowScreenLinks(openStorage: OpenStorage, key: string, show: boolean): boolean {
  try {
    const storage = openStorage();
    if (show) storage.setItem(key, storedOn);
    else storage.removeItem(key);
    return true;
  } catch {
    return false;
  }
}
