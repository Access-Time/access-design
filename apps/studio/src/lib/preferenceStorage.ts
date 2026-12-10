/** The part of the Web Storage API that Studio preferences use. */
export interface PreferenceStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/**
 * Returns the storage. It can throw, for example when the browser blocks
 * site data, so every use goes through a function.
 */
export type OpenStorage = () => PreferenceStorage;

export const openLocalStorage: OpenStorage = () => window.localStorage;

/**
 * Names a preference of one design folder. A static entry document is
 * identified by its folder URL. Every local process serves its folder at the
 * root of the same default origin, so it also sends a design folder ID.
 */
export function designFolderKey(prefix: string, designFolderId: string | undefined, pathname: string): string {
  const folderUrl = pathname.slice(0, pathname.lastIndexOf("/") + 1);
  return prefix + JSON.stringify([designFolderId ?? null, folderUrl]);
}
