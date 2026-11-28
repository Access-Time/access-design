import { afterEach, expect, test } from "vitest";
import { makeInteractionsInert } from "./inertInteractions";

afterEach(() => document.body.replaceChildren());

const cancelledTypes = ["click", "auxclick", "dblclick", "mousedown", "submit", "dragstart"];

function find(root: ParentNode, selector: string): Element {
  const element = root.querySelector(selector);
  if (!element) throw new Error(`The test screen has no ${selector}.`);
  return element;
}

function dispatch(target: Element, type: string): boolean {
  return target.dispatchEvent(new Event(type, { bubbles: true, cancelable: true }));
}

test("cancels default actions inside the screen until it is restored", () => {
  const screen = document.createElement("div");
  screen.innerHTML = "<form><span>Control</span></form>";
  const outside = document.createElement("span");
  document.body.append(screen, outside);
  const control = find(screen, "span");

  const restore = makeInteractionsInert(screen);
  for (const type of cancelledTypes) {
    expect(dispatch(control, type), type).toBe(false);
    expect(dispatch(outside, type), `${type} outside the screen`).toBe(true);
  }
  expect(dispatch(control, "keydown")).toBe(true);
  expect(dispatch(control, "pointerdown")).toBe(true);

  restore();
  for (const type of cancelledTypes) expect(dispatch(control, type), type).toBe(true);
});

test("lets every event reach its target and the document", () => {
  const screen = document.createElement("div");
  screen.innerHTML = "<button>Go</button>";
  document.body.append(screen);
  const button = find(screen, "button");
  const seen: string[] = [];
  const record = (event: Event) => { seen.push(`${event.type}@${(event.target as Element).localName}`); };
  for (const type of cancelledTypes) {
    button.addEventListener(type, record);
    document.addEventListener(type, record);
  }

  const restore = makeInteractionsInert(screen);
  for (const type of cancelledTypes) dispatch(button, type);
  restore();
  for (const type of cancelledTypes) document.removeEventListener(type, record);

  expect(seen).toEqual(cancelledTypes.flatMap((type) => [`${type}@button`, `${type}@button`]));
});
