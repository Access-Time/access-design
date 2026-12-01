/** A pan or zoom that has no new step for this long has ended. */
export const motionIdleMs = 150;

/**
 * Tracks whether the view is moving. Drags, wheel input, keys, and zoom
 * buttons all report steps, so one rule covers every gesture.
 */
export function createCanvasMotion(setMoving: (moving: boolean) => void) {
  let timer: ReturnType<typeof setTimeout> | undefined;

  const stop = (): void => {
    if (timer === undefined) return;
    clearTimeout(timer);
    timer = undefined;
    setMoving(false);
  };

  return {
    step(): void {
      if (timer === undefined) setMoving(true);
      else clearTimeout(timer);
      timer = setTimeout(stop, motionIdleMs);
    },
    stop,
  };
}
