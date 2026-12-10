import { useRef } from "react";
import { createPanGesture, type PanPointerEvent } from "./panGesture";

export function usePanGesture(onPress: (event: PanPointerEvent) => void, onPan: (dx: number, dy: number) => void) {
  const callbacks = useRef({ onPress, onPan });
  callbacks.current = { onPress, onPan };
  const gesture = useRef<ReturnType<typeof createPanGesture> | undefined>(undefined);
  gesture.current ??= createPanGesture((event) => callbacks.current.onPress(event), (dx, dy) => callbacks.current.onPan(dx, dy));
  return gesture.current;
}
