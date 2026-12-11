import { afterEach, expect, test, vi } from "vitest";
import { prepareScreenLink } from "../../rendering/screenLinks";
import { createCanvasInteraction, type CanvasIntent } from "./canvasInteraction";

afterEach(() => document.body.replaceChildren());

const link = { source: "screens/a.html", value: "b.html" };

/**
 * A canvas with one mounted screen that holds a screen link, wired to the
 * interaction as Studio wires it. Events dispatched on its elements are
 * recorded as the intents that the interaction returns.
 */
function canvas() {
  const element = document.createElement("main");
  element.tabIndex = 0;
  element.innerHTML = `
    <div data-ad-screen="screens/a.html">
      <button id="link" data-access-design-link="b.html"><span id="label">B</span></button>
      <p id="text">Text</p>
    </div>`;
  for (const child of element.querySelectorAll("[data-ad-screen] *")) prepareScreenLink(child);
  const capture = vi.fn();
  element.setPointerCapture = capture;
  document.body.append(element);

  const interaction = createCanvasInteraction();
  const intents: CanvasIntent[] = [];
  const record = (intent: CanvasIntent | undefined): void => { if (intent) intents.push(intent); };
  element.addEventListener("pointerdown", (event) => record(interaction.pointerDown(event)));
  element.addEventListener("pointermove", (event) => record(interaction.pointerMove(event)));
  element.addEventListener("pointerup", (event) => record(interaction.pointerEnd(event)));
  element.addEventListener("pointercancel", (event) => record(interaction.pointerEnd(event)));
  element.addEventListener("click", (event) => record(interaction.click(event)));
  element.addEventListener("keydown", (event) => record(interaction.key(event)));
  element.addEventListener("wheel", (event) => record(interaction.wheel(event)));

  const byId = (id: string): HTMLElement => element.querySelector<HTMLElement>(`#${id}`)!;
  const pointer = (type: string, target: Element, x: number, y: number, init: PointerEventInit = {}): void => {
    target.dispatchEvent(new PointerEvent(type, { bubbles: true, button: 0, isPrimary: true, pointerId: 1, clientX: x, clientY: y, ...init }));
  };
  return {
    element,
    capture,
    intents,
    byId,
    press: (target: Element, x = 10, y = 10, init?: PointerEventInit) => pointer("pointerdown", target, x, y, init),
    move: (target: Element, x: number, y: number, init?: PointerEventInit) => pointer("pointermove", target, x, y, init),
    release: (target: Element, x = 10, y = 10, init?: PointerEventInit) => pointer("pointerup", target, x, y, init),
    /** A click that a pointer makes: its `detail` counts the presses. */
    pointerClick: (target: Element) => target.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 })),
    key: (target: Element, key: string) => {
      const event = new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true });
      target.dispatchEvent(event);
      return event;
    },
  };
}

test("a press and click on a screen link follows it, and keeps the focus for the followed screen", () => {
  const { byId, press, release, pointerClick, intents } = canvas();
  press(byId("label"));
  release(byId("label"));
  pointerClick(byId("label"));
  expect(intents).toEqual([{ kind: "follow", link }]);
});

test("a press and click that misses every screen link clears the focus and flashes the screen links", () => {
  const { element, byId, press, release, pointerClick, intents } = canvas();
  press(byId("text"));
  release(byId("text"));
  pointerClick(byId("text"));
  press(element);
  release(element);
  pointerClick(element);
  expect(intents).toEqual([{ kind: "clearFocus" }, { kind: "flash" }, { kind: "clearFocus" }, { kind: "flash" }]);
});

test("a drag pans by each movement and captures the pointer once it passes the threshold", () => {
  const { element, capture, press, move, release, intents } = canvas();
  press(element, 10, 20);
  move(element, 13, 20);
  expect(capture).not.toHaveBeenCalled();
  move(element, 14, 22);
  expect(capture).toHaveBeenCalledExactlyOnceWith(1);
  move(element, 20, 22);
  release(element, 20, 22);
  move(element, 30, 30);
  expect(intents).toEqual([
    { kind: "clearFocus" },
    { kind: "pan", dx: 3, dy: 0 },
    { kind: "pan", dx: 1, dy: 2 },
    { kind: "pan", dx: 6, dy: 0 },
  ]);
  expect(capture).toHaveBeenCalledOnce();
});

test("a drag ignores other pointers and buttons, and a cancel ends it", () => {
  const { element, press, move, intents } = canvas();
  press(element, 10, 10, { button: 2 });
  press(element, 10, 10, { isPrimary: false });
  move(element, 50, 50);
  expect(intents).toEqual([]);
  press(element);
  move(element, 50, 50, { pointerId: 2 });
  element.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 2 }));
  move(element, 12, 10);
  element.dispatchEvent(new PointerEvent("pointercancel", { bubbles: true, pointerId: 1 }));
  move(element, 20, 10);
  expect(intents).toEqual([{ kind: "clearFocus" }, { kind: "pan", dx: 2, dy: 0 }]);
});

test("a press on a screen link that then drags pans and does not follow the link or flash", () => {
  const { byId, press, move, release, pointerClick, intents } = canvas();
  press(byId("label"), 10, 10);
  move(byId("label"), 40, 10);
  release(byId("label"), 40, 10);
  pointerClick(byId("label"));
  expect(intents).toEqual([{ kind: "pan", dx: 30, dy: 0 }]);
});

test("the click that the browser sends to the canvas after a drag does not flash", () => {
  const { element, press, move, release, pointerClick, intents } = canvas();
  press(element, 10, 10);
  move(element, 10, 40);
  release(element, 10, 40);
  pointerClick(element);
  expect(intents).toEqual([{ kind: "clearFocus" }, { kind: "pan", dx: 0, dy: 30 }]);
});

test("a press that moves less than the threshold stays a click and follows the link", () => {
  const { byId, press, move, release, pointerClick, intents } = canvas();
  press(byId("label"), 10, 10);
  move(byId("label"), 12, 11);
  release(byId("label"), 12, 11);
  pointerClick(byId("label"));
  expect(intents).toEqual([{ kind: "pan", dx: 2, dy: 1 }, { kind: "follow", link }]);
});

test("after a drag, a click without a pointer still follows a screen link or flashes", () => {
  const { element, byId, press, move, release, intents } = canvas();
  press(element, 10, 10);
  move(element, 50, 10);
  release(element, 50, 10);
  intents.length = 0;
  // Space on a focused button, assistive technology, and `element.click()` make a click with `detail` 0.
  byId("link").click();
  byId("text").click();
  expect(intents).toEqual([{ kind: "follow", link }, { kind: "flash" }]);
});

test("after a drag, Enter on a focused screen link follows it and cancels the key", () => {
  const { element, byId, press, move, release, key, intents } = canvas();
  press(element, 10, 10);
  move(element, 50, 10);
  release(element, 50, 10);
  intents.length = 0;
  const enter = key(byId("link"), "Enter");
  expect(enter.defaultPrevented).toBe(true);
  expect(intents).toEqual([{ kind: "follow", link }]);
});

test("the next press after a drag makes pointer clicks work again", () => {
  const { element, byId, press, move, release, pointerClick, intents } = canvas();
  press(element, 10, 10);
  move(element, 50, 10);
  release(element, 50, 10);
  press(byId("label"));
  release(byId("label"));
  pointerClick(byId("label"));
  expect(intents.at(-1)).toEqual({ kind: "follow", link });
});

test("Enter outside a screen link, and other keys on a screen link, do nothing", () => {
  const { element, byId, key, intents } = canvas();
  expect(key(byId("text"), "Enter").defaultPrevented).toBe(false);
  expect(key(element, "Enter").defaultPrevented).toBe(false);
  expect(key(byId("link"), "ArrowLeft").defaultPrevented).toBe(false);
  expect(key(byId("link"), "x").defaultPrevented).toBe(false);
  expect(intents).toEqual([]);
});

test("arrow keys pan only while the canvas itself has focus, and other keys do nothing", () => {
  const { element, byId, key, intents } = canvas();
  expect(key(byId("text"), "ArrowLeft").defaultPrevented).toBe(false);
  expect(key(element, "ArrowLeft").defaultPrevented).toBe(true);
  expect(key(element, "Escape").defaultPrevented).toBe(false);
  expect(key(element, "x").defaultPrevented).toBe(false);
  expect(intents).toEqual([{ kind: "pan", dx: 40, dy: 0 }]);
});

test("the wheel pans by default, and Ctrl or Cmd with the wheel zooms in either direction", () => {
  const { element, intents } = canvas();
  const wheel = (init: WheelEventInit) => {
    const event = new WheelEvent("wheel", { bubbles: true, cancelable: true, deltaX: 10, deltaY: 20, ...init });
    element.dispatchEvent(event);
    return event.defaultPrevented;
  };
  expect([wheel({}), wheel({ ctrlKey: true, deltaY: -10 }), wheel({ metaKey: true })]).toEqual([true, true, true]);
  expect(intents).toEqual([
    { kind: "pan", dx: -10, dy: -20 },
    { kind: "zoom", factor: 1.05 },
    { kind: "zoom", factor: 1 / 1.05 },
  ]);
});
