import { expect, test, vi } from "vitest";
import { canvasClick, canvasKey, canvasPress, canvasWheel } from "./canvasEvents";

const link = { source: "screens/a.html", value: "b.html" };
const linkElement = {};

function linkActions() {
  return {
    panBy: vi.fn(),
    zoomBy: vi.fn(),
    clearFocus: vi.fn(),
    followScreenLink: vi.fn(),
    flashScreenLinks: vi.fn(),
    screenLinkAt: (target: unknown) => (target === linkElement ? link : undefined),
  };
}

test("a click on a screen link follows it and does not flash the screen links", () => {
  const actions = linkActions();
  canvasClick({ target: linkElement, detail: 1, moved: false }, actions);
  expect(actions.followScreenLink).toHaveBeenCalledExactlyOnceWith(link);
  expect(actions.flashScreenLinks).not.toHaveBeenCalled();
});

test("a click on a screen link after a drag neither follows it nor flashes the screen links", () => {
  const actions = linkActions();
  canvasClick({ target: linkElement, detail: 1, moved: true }, actions);
  expect(actions.followScreenLink).not.toHaveBeenCalled();
  expect(actions.flashScreenLinks).not.toHaveBeenCalled();
});

test("a click without a pointer follows a screen link or flashes even after a drag", () => {
  const actions = linkActions();
  canvasClick({ target: linkElement, detail: 0, moved: true }, actions);
  expect(actions.followScreenLink).toHaveBeenCalledExactlyOnceWith(link);
  canvasClick({ target: {}, detail: 0, moved: true }, actions);
  expect(actions.flashScreenLinks).toHaveBeenCalledOnce();
});

test("a click that misses a screen link flashes all screen links, and a drag does not", () => {
  const actions = linkActions();
  canvasClick({ target: {}, detail: 1, moved: true }, actions);
  expect(actions.flashScreenLinks).not.toHaveBeenCalled();
  canvasClick({ target: {}, detail: 1, moved: false }, actions);
  expect(actions.flashScreenLinks).toHaveBeenCalledOnce();
  expect(actions.followScreenLink).not.toHaveBeenCalled();
});

test("a press clears the focus except on a screen link", () => {
  const actions = linkActions();
  canvasPress({ target: linkElement }, actions);
  expect(actions.clearFocus).not.toHaveBeenCalled();
  canvasPress({ target: {} }, actions);
  expect(actions.clearFocus).toHaveBeenCalledOnce();
});

test("Enter on a focused screen link follows it once and cancels the key, so no click follows it again", () => {
  const canvas = {}, actions = linkActions();
  const event = { target: linkElement, currentTarget: canvas, key: "Enter", preventDefault: vi.fn() };
  canvasKey(event, actions);
  expect(actions.followScreenLink).toHaveBeenCalledExactlyOnceWith(link);
  expect(event.preventDefault).toHaveBeenCalledOnce();
  canvasKey({ ...event, key: "ArrowLeft" }, actions);
  canvasKey({ ...event, target: {} }, actions);
  canvasKey({ ...event, target: canvas }, actions);
  expect(actions.followScreenLink).toHaveBeenCalledOnce();
  expect(actions.panBy).not.toHaveBeenCalled();
  expect(event.preventDefault).toHaveBeenCalledOnce();
});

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
  const target = {}, actions = linkActions();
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
