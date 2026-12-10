import { resolveScreenLink, screenLinkAttribute } from "@access-design/shared/screenLinks";
import { screenAttribute, studioScreenLinkAttribute, unavailableScreenLinkAttribute } from "./screenBaseStyles";

/** A screen link that a reviewer follows: the path of the screen that holds it, and its raw value. */
export interface ScreenLinkTarget {
  source: string;
  value: string;
}

/** The closest prepared screen link of an event target, inside a mounted screen. */
export function findScreenLink(target: EventTarget | null): ScreenLinkTarget | undefined {
  if (!(target instanceof Element)) return undefined;
  const link = target.closest(`[${studioScreenLinkAttribute}]`);
  const source = link?.closest(`[${screenAttribute}]`)?.getAttribute(screenAttribute);
  if (!link || !source) return undefined;
  return { source, value: link.getAttribute(screenLinkAttribute) ?? "" };
}

/** Marks each screen link in `root` whose target is not one of `screenPaths`, and unmarks the others. */
export function markScreenLinkAvailability(root: ParentNode, screenPaths: ReadonlySet<string>): void {
  for (const link of root.querySelectorAll(`[${studioScreenLinkAttribute}]`)) {
    const target = findScreenLink(link);
    const available = target !== undefined && resolveScreenLink(target.source, target.value, screenPaths).kind === "screen";
    link.toggleAttribute(unavailableScreenLinkAttribute, !available);
  }
}
