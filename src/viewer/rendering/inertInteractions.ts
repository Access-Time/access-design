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

/** Makes authored interactions inert. Returns a function that removes the listeners. */
export function makeInteractionsInert(screen: HTMLElement): () => void {
  for (const type of cancelledEvents) screen.addEventListener(type, cancelDefault, { capture: true });
  return () => {
    for (const type of cancelledEvents) screen.removeEventListener(type, cancelDefault, { capture: true });
  };
}

/** Elements that can take keyboard focus, which would let a reviewer type into the design. */
export const focusableSelector = "a[href], area[href], button, input, select, textarea, summary, iframe, [tabindex], [contenteditable]";
