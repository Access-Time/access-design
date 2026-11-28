import { useRef } from "react";
import { createPanGesture } from "./panGesture";

export function usePanGesture(onPress: () => void, onPan: (dx: number, dy: number) => void) {
  const callbacks = useRef({ onPress, onPan });
  callbacks.current = { onPress, onPan };
  const gesture = useRef<ReturnType<typeof createPanGesture> | undefined>(undefined);
  gesture.current ??= createPanGesture(() => callbacks.current.onPress(), (dx, dy) => callbacks.current.onPan(dx, dy));
  return gesture.current;
}
