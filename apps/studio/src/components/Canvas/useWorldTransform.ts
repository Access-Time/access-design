import { useLayoutEffect, useRef } from "react";
import { createCanvasMotion } from "./canvasMotion";
import { showWorldTransform, type WorldTransform } from "./worldTransform";

/** Shows `transform` on the element in `worldRef`. Call `onMove` for each pan or zoom step of a gesture. */
export function useWorldTransform(transform: string) {
  const worldRef = useRef<HTMLDivElement>(null);
  const shown = useRef<{ world: WorldTransform; motion: ReturnType<typeof createCanvasMotion> } | undefined>(undefined);
  const latest = useRef(transform);
  latest.current = transform;

  useLayoutEffect(() => {
    const element = worldRef.current;
    if (!element) return;
    const world = showWorldTransform(element, latest.current);
    const motion = createCanvasMotion((moving) => world.setMoving(moving));
    shown.current = { world, motion };
    return () => {
      motion.stop();
      world.stop();
      shown.current = undefined;
    };
  }, []);

  useLayoutEffect(() => shown.current?.world.show(transform), [transform]);

  return { worldRef, onMove: () => shown.current?.motion.step() };
}
