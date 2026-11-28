import { useEffect, useState } from "react";
import type { ScreenRecord } from "@access-design/shared/snapshot";
import type { DesignChangeFeed } from "../../lib/designChangeFeed";
import { createScreenNames } from "./screenNames";

export function useScreenNames(screens: readonly ScreenRecord[], changes: DesignChangeFeed): ReadonlyMap<string, string> {
  const [names, setNames] = useState<ReadonlyMap<string, string>>(new Map());
  const [store] = useState(() => createScreenNames(setNames));
  useEffect(() => store.subscribe(changes), [store, changes]);
  useEffect(() => { store.update(screens); }, [store, screens]);
  return names;
}
