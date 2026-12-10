import { expect, test, vi } from "vitest";
import { createPanGesture, type PanPointerEvent } from "./panGesture";

test("primary drags pan incrementally and capture only after the threshold", () => {
  const press = vi.fn(), pan = vi.fn(), capture = vi.fn();
  const gesture = createPanGesture(press, pan);
  const event: PanPointerEvent = { button: 0, isPrimary: true, pointerId: 1, clientX: 10, clientY: 20, target: null, currentTarget: { setPointerCapture: capture } };
  gesture.onPointerDown({ ...event, button: 1 });
  gesture.onPointerDown({ ...event, isPrimary: false });
  expect(press).not.toHaveBeenCalled();
  gesture.onPointerDown(event);
  expect(press).toHaveBeenCalledExactlyOnceWith(event);
  gesture.onPointerMove({ ...event, pointerId: 2, clientX: 100 });
  expect(pan).not.toHaveBeenCalled();
  gesture.onPointerMove({ ...event, clientX: 13 });
  expect(capture).not.toHaveBeenCalled();
  gesture.onPointerMove({ ...event, clientX: 14, clientY: 22 });
  expect(capture).toHaveBeenCalledExactlyOnceWith(1);
  expect(pan.mock.calls).toEqual([[3, 0], [1, 2]]);
  gesture.onPointerUp({ ...event, pointerId: 2 });
  gesture.onPointerMove({ ...event, clientX: 15, clientY: 22 });
  expect(pan).toHaveBeenLastCalledWith(1, 0);
  gesture.onPointerCancel(event);
  gesture.onPointerMove(event);
  expect(pan).toHaveBeenCalledTimes(3);
});

test("a press has moved only after the pointer passes the capture threshold, until the next press", () => {
  const gesture = createPanGesture(vi.fn(), vi.fn());
  const event: PanPointerEvent = { button: 0, isPrimary: true, pointerId: 1, clientX: 10, clientY: 20, target: null, currentTarget: { setPointerCapture: vi.fn() } };
  expect(gesture.pressMoved()).toBe(false);
  gesture.onPointerDown(event);
  gesture.onPointerMove({ ...event, clientX: 13 });
  gesture.onPointerUp(event);
  expect(gesture.pressMoved()).toBe(false);
  gesture.onPointerDown(event);
  gesture.onPointerMove({ ...event, clientX: 30 });
  gesture.onPointerUp(event);
  // The click that follows the pointer release still sees the drag.
  expect(gesture.pressMoved()).toBe(true);
  gesture.onPointerDown(event);
  expect(gesture.pressMoved()).toBe(false);
});
