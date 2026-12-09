import { useLayoutEffect, useRef } from "react";
import { createCanvasMotion } from "./canvasMotion";
import { pauseWorldAnimations, type WorldAnimationPause } from "./worldAnimationPause";
import { showWorldTransform, type WorldTransform } from "./worldTransform";

interface ShownWorld {
  world: WorldTransform;
  pause: WorldAnimationPause;
  motion: ReturnType<typeof createCanvasMotion>;
}

/**
 * Shows `transform` on the element in `worldRef` and pauses its animations at a small `zoom`.
 * Call `onMove` for each pan or zoom step of a gesture.
 */
export function useWorldTransform(transform: string, zoom: number) {
  const worldRef = useRef<HTMLDivElement>(null);
  const shown = useRef<ShownWorld | undefined>(undefined);
  const latest = useRef({ transform, zoom });
  latest.current = { transform, zoom };

  useLayoutEffect(() => {
    const element = worldRef.current;
    if (!element) return;
    const world = showWorldTransform(element, latest.current.transform);
    const pause = pauseWorldAnimations(element, latest.current.zoom);
    const motion = createCanvasMotion((moving) => world.setMoving(moving));
    shown.current = { world, pause, motion };
    return () => {
      motion.stop();
      pause.stop();
      world.stop();
      shown.current = undefined;
    };
  }, []);

  useLayoutEffect(() => shown.current?.world.show(transform), [transform]);
  useLayoutEffect(() => shown.current?.pause.show(zoom), [zoom]);

  return { worldRef, onMove: () => shown.current?.motion.step() };
}
