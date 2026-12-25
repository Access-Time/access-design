import { afterEach, expect, test } from "vitest";
import { hasInteractiveRole, isLinkTarget, makeInteractionsInert } from "./inertInteractions";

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

test("an element has an interactive role from its role attribute or, without one, from its element type", () => {
  const container = document.createElement("div");
  container.innerHTML = `
    <a href="next.html">yes</a><a>no</a><button>yes</button><input>yes<input type="HIDDEN">no<select></select>yes
    <textarea></textarea>yes<summary>yes</summary><div>no</div>
    <div role=" Tab ">yes</div><div role="link button">yes</div><div role="region">no</div><div role="">no</div>
    <button role="presentation">no</button><a href="next.html" role="img">no</a>`;
  const roles = Array.from(container.children, (element) => hasInteractiveRole(element));
  expect(roles).toEqual([true, false, true, true, false, true, true, true, false, true, true, false, false, false, false]);
});

test("a link target is the href or xlink:href of an a or area element, in any letter case", () => {
  expect(isLinkTarget("a", "href")).toBe(true);
  expect(isLinkTarget("AREA", "HREF")).toBe(true);
  expect(isLinkTarget("a", "xlink:href")).toBe(true);
  expect(isLinkTarget("link", "href")).toBe(false);
  expect(isLinkTarget("use", "href")).toBe(false);
  expect(isLinkTarget("form", "action")).toBe(false);
  expect(isLinkTarget("button", "formaction")).toBe(false);
  expect(isLinkTarget("a", "ping")).toBe(false);
});
