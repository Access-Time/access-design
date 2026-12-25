/**
 * Default actions that would run the design as an application: follow links,
 * submit forms, toggle controls, focus fields, select text, or start drags.
 * Listeners only cancel the default action. They do not stop propagation, so
 * feedback tools and canvas gestures still receive every event and target.
 */
const cancelledEvents = ["click", "auxclick", "dblclick", "mousedown", "submit", "dragstart"] as const;

function cancelDefault(event: Event): void {
  event.preventDefault();
}

export function makeInteractionsInert(screen: HTMLElement): () => void {
  for (const type of cancelledEvents) screen.addEventListener(type, cancelDefault, { capture: true });
  return () => {
    for (const type of cancelledEvents) screen.removeEventListener(type, cancelDefault, { capture: true });
  };
}

/**
 * The target that each link in a screen gets in place of its own. A host page
 * can stop a click on a link before Studio receives it: a Notion HTML block
 * stops each click on a link to another URL and asks to open that URL. It lets
 * a link to a fragment of the same document through. The element stays a link,
 * so its role, its link styles, and selectors such as `a[href]` still apply.
 */
export const inertLinkTarget = "#access-design-inert-link";

/** Whether the attribute is the target of an `<a>` or `<area>` link, in HTML or SVG. */
export function isLinkTarget(elementName: string, attributeName: string): boolean {
  const element = elementName.toLowerCase();
  const attribute = attributeName.toLowerCase();
  return (element === "a" || element === "area") && (attribute === "href" || attribute === "xlink:href");
}

export const focusableSelector = "a[href], area[href], button, input, select, textarea, summary, iframe, [tabindex], [contenteditable]";

const interactiveElementSelector = "a[href], area[href], button, input:not([type=hidden i]), select, textarea, summary";
const interactiveRoles = new Set([
  "button", "checkbox", "combobox", "gridcell", "link", "listbox", "menuitem", "menuitemcheckbox", "menuitemradio",
  "option", "radio", "searchbox", "slider", "spinbutton", "switch", "tab", "textbox", "treeitem",
]);

/**
 * Whether the element has an interactive role of its own, from its `role`
 * attribute or, without one, from its element type.
 */
export function hasInteractiveRole(element: Element): boolean {
  const role = element.getAttribute("role")?.trim().toLowerCase().split(/\s+/)[0];
  if (role) return interactiveRoles.has(role);
  return element.matches(interactiveElementSelector);
}
