import { expect, test, vi } from "vitest";
import { canvasKey, canvasWheel } from "./canvasEvents";

test("wheel pans by default and modifier wheel zooms in either direction", () => {
  const actions = { panBy: vi.fn(), zoomBy: vi.fn() };
  const event = { preventDefault: vi.fn(), ctrlKey: false, metaKey: false, deltaX: 10, deltaY: 20 };
  canvasWheel(event, actions);
  expect(actions.panBy).toHaveBeenCalledExactlyOnceWith(-10, -20);
  canvasWheel({ ...event, ctrlKey: true, deltaY: -10 }, actions);
  expect(actions.zoomBy).toHaveBeenLastCalledWith(1.05);
  canvasWheel({ ...event, metaKey: true }, actions);
  expect(actions.zoomBy).toHaveBeenLastCalledWith(1 / 1.05);
  expect(event.preventDefault).toHaveBeenCalledTimes(3);
});

test("arrow keys pan only while the canvas itself has focus, and other keys do nothing", () => {
  const target = {}, actions = { panBy: vi.fn(), zoomBy: vi.fn() };
  const event = { target, currentTarget: target, key: "ArrowLeft", preventDefault: vi.fn() };
  canvasKey({ ...event, target: {} }, actions);
  expect(actions.panBy).not.toHaveBeenCalled();
  canvasKey(event, actions);
  expect(actions.panBy).toHaveBeenCalledExactlyOnceWith(40, 0);
  expect(event.preventDefault).toHaveBeenCalledOnce();
  canvasKey({ ...event, key: "Escape" }, actions);
  canvasKey({ ...event, key: "x" }, actions);
  expect(actions.panBy).toHaveBeenCalledOnce();
  expect(event.preventDefault).toHaveBeenCalledOnce();
});
