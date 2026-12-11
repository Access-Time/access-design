import { resolveScreenLink, screenLinkAttribute } from "@access-design/shared/screenLinks";
import type { DesignFolderData, ScreenRecord } from "@access-design/shared/snapshot";
import { hasInteractiveRole } from "../inertInteractions";
import { screenAttribute } from "../screenAttribute";
import {
  flashScreenLinksAttribute,
  screenLinkFlashDuration,
  studioScreenLinkAttribute,
  unavailableScreenLinkAttribute,
} from "./screenLinkStyles";

/** A screen link that a reviewer follows: the path of the screen that holds it, and its raw value. */
export interface ScreenLink {
  source: string;
  value: string;
}

/**
 * Prepares one element of a screen source, before the screen is mounted.
 * The design cannot set the Studio states itself, so this removes them first.
 * A screen link stays in keyboard focus so a reviewer can follow it, and it
 * gets a link role unless it has an interactive role of its own.
 */
export function prepareScreenLink(element: Element): void {
  // A forged screen attribute would change the screen that links resolve from.
  element.removeAttribute(screenAttribute);
  element.removeAttribute(flashScreenLinksAttribute);
  element.removeAttribute(unavailableScreenLinkAttribute);
  const isScreenLink = element.hasAttribute(screenLinkAttribute);
  element.toggleAttribute(studioScreenLinkAttribute, isScreenLink);
  if (!isScreenLink) return;
  element.setAttribute("tabindex", "0");
  if (!hasInteractiveRole(element)) element.setAttribute("role", "link");
}

/** The closest prepared screen link of an event target, inside a mounted screen. */
export function screenLinkAt(target: unknown): ScreenLink | undefined {
  if (!(target instanceof Element)) return undefined;
  const link = target.closest(`[${studioScreenLinkAttribute}]`);
  const source = link?.closest(`[${screenAttribute}]`)?.getAttribute(screenAttribute);
  if (!link || !source) return undefined;
  return { source, value: link.getAttribute(screenLinkAttribute) ?? "" };
}

interface ScreenIndex {
  paths: ReadonlySet<string>;
  screens: ReadonlyMap<string, ScreenRecord>;
}

/** Every screen frame and the Studio state resolve against the same data, so the index is built once for each data object. */
const indexes = new WeakMap<DesignFolderData, ScreenIndex>();

function screenIndex(data: DesignFolderData): ScreenIndex {
  let index = indexes.get(data);
  if (!index) {
    const screens = new Map(data.screens.map((screen) => [screen.path, screen]));
    index = { paths: new Set(screens.keys()), screens };
    indexes.set(data, index);
  }
  return index;
}

/**
 * The screen that a screen link leads to, or `undefined` when its target is not
 * available. This is the only availability rule, so the marks and a followed link agree.
 */
export function screenLinkTarget(link: ScreenLink, data: DesignFolderData): ScreenRecord | undefined {
  const { paths, screens } = screenIndex(data);
  const resolved = resolveScreenLink(link.source, link.value, paths);
  return resolved.kind === "screen" ? screens.get(resolved.path) : undefined;
}

/** Marks each screen link in `root` whose target is not available in `data`, and unmarks the others. */
export function markScreenLinkAvailability(root: ParentNode, data: DesignFolderData): void {
  for (const element of root.querySelectorAll(`[${studioScreenLinkAttribute}]`)) {
    const link = screenLinkAt(element);
    const available = link !== undefined && screenLinkTarget(link, data) !== undefined;
    element.toggleAttribute(unavailableScreenLinkAttribute, !available);
  }
}

export interface ScreenLinkFlash {
  /** Marks all screen links in the world, or starts the marks again. */
  flash(): void;
  stop(): void;
}

/**
 * Flashes the screen links below `world`. While the flash attribute is set,
 * the screen base styles animate the outline of each screen link. Each flash
 * sets another value, so the CSS animation starts again on a new click. The
 * attribute is removed when the animation ends.
 */
export function createScreenLinkFlash(world: Element): ScreenLinkFlash {
  let run = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const end = (): void => {
    clearTimeout(timer);
    timer = undefined;
    world.removeAttribute(flashScreenLinksAttribute);
  };

  return {
    flash() {
      clearTimeout(timer);
      run = run === 1 ? 2 : 1;
      world.setAttribute(flashScreenLinksAttribute, String(run));
      timer = setTimeout(end, screenLinkFlashDuration);
    },
    stop: end,
  };
}
