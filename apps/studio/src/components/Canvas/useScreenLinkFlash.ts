import { useEffect, useRef, type RefObject } from "react";
import { createScreenLinkFlash, type ScreenLinkFlash } from "./screenLinkFlash";

/** Connects the screen link flash to the canvas world in `worldRef`. Returns the function that starts a flash. */
export function useScreenLinkFlash(worldRef: RefObject<HTMLElement | null>): () => void {
  const flash = useRef<ScreenLinkFlash | undefined>(undefined);
  useEffect(() => {
    const world = worldRef.current;
    if (!world) return;
    const created = createScreenLinkFlash(world);
    flash.current = created;
    return () => {
      created.stop();
      flash.current = undefined;
    };
  }, [worldRef]);
  return () => flash.current?.flash();
}
