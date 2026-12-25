import { focusableSelector, inertLinkTarget, isLinkTarget, makeInteractionsInert } from "./inertInteractions";
import { resolveInlineStyleUrls, resolveReference, resolveSrcset, type LinkResource } from "./resourceUrls";
import { screenAttribute } from "./screenAttribute";
import { installScreenBaseStyles } from "./screenBaseStyles";
import { prepareScreenLink } from "./screenLinks";
import {
  readScreenMetadata,
  type PartialScreenSize,
  type ScreenHead,
  type ScreenMetadata,
} from "@access-design/shared/screenMetadata";
import { removedElementNames } from "@access-design/shared/removedElements";
import { attributeAction, isStylesheetLink } from "@access-design/shared/resourceRules";
import { readAuthoredCssSize } from "./authoredCssSize";
import { collectScreenCss, type CssSource, type ReadStyleSheet, type ScreenCss } from "./screenStyles";
import type { DesignFiles } from "./designFiles";
import { adoptScreenStyles, screenStylesAttribute } from "./screenStyleSheets";

export interface PreparedScreen extends ScreenMetadata {
  /** Track missing resources too, so creating them later triggers a reload. */
  dependencies: ReadonlySet<string>;
  /** Problems with the files of the screen, such as a file that an export does not contain. */
  fileProblems: readonly string[];
  mount(host: HTMLElement): MountedScreen;
}

export interface MountedScreen {
  cssSize: PartialScreenSize;
  remove(): void;
}

const removedElements = removedElementNames.join(", ");

/**
 * A screen that could not be prepared. `dependencies` holds the design files
 * found before the failure, so a change to one of them can start a new attempt.
 */
export class ScreenLoadError extends Error {
  constructor(cause: unknown, readonly dependencies: ReadonlySet<string>) {
    super(cause instanceof Error ? cause.message : String(cause), { cause });
    this.name = "ScreenLoadError";
  }
}

/**
 * Use real DOM instead of an iframe so hit testing and feedback tools reach internal elements.
 * The metadata comes from the same source that is rendered, so a screen that
 * changes during a save never shows one version at the size of another.
 * `files` reads the screen, its stylesheets, and gives the URLs of its
 * resources. Rejects with a `ScreenLoadError`.
 */
export async function prepareScreen(screenPath: string, files: DesignFiles): Promise<PreparedScreen> {
  const sourceUrl = files.urlOf(screenPath);
  const reads = files.readScreen(screenPath);
  const { link, readStyleSheet } = reads;
  let source: Document, metadata: ScreenMetadata, css: ScreenCss[];
  try {
    const html = await reads.source();
    source = new DOMParser().parseFromString(html, "text/html");
    metadata = readScreenMetadata(readScreenHead(source), screenPath.slice(screenPath.lastIndexOf("/") + 1));
    css = await collectScreenCss(await readCssSources(source, sourceUrl, link, readStyleSheet), link, readStyleSheet);
    sanitizeAndResolve(source, sourceUrl, link);
  } catch (error) {
    throw new ScreenLoadError(error, new Set(reads.dependencies));
  }

  return {
    ...metadata,
    dependencies: new Set(reads.dependencies),
    fileProblems: reads.problems(),
    mount(host) {
      installScreenBaseStyles();
      const screen = document.createElement("div");
      screen.setAttribute(screenAttribute, screenPath);

      screen.append(createDocumentCopy(source));
      // Shared sheets are counted, so adopt them only after the copy that could fail.
      const styles = adoptScreenStyles(css, files.installFonts);
      screen.setAttribute(screenStylesAttribute, styles.keys);
      host.append(screen);
      propagateCanvasBackground(screen);
      const restoreInteractions = makeInteractionsInert(screen);

      return {
        cssSize: readAuthoredCssSize(screen),
        remove() {
          restoreInteractions();
          screen.remove();
          styles.release();
        },
      };
    },
  };
}

/**
 * The title and metadata tags as the CLI reads them: HTML elements only, and
 * not inside `<template>` content.
 */
function readScreenHead(source: Document): ScreenHead {
  const meta = Array.from(source.getElementsByTagName("meta"))
    .filter((element) => element instanceof HTMLMetaElement && element.hasAttribute("name"))
    .map((element) => ({ name: element.getAttribute("name") ?? "", content: element.getAttribute("content") }));
  return { title: source.title, meta };
}

async function readCssSources(
  source: Document,
  sourceUrl: URL,
  link: LinkResource,
  readStyleSheet: ReadStyleSheet,
): Promise<CssSource[]> {
  const sources: CssSource[] = [];
  for (const element of Array.from(source.querySelectorAll("link, style"))) {
    const media = element.getAttribute("media")?.trim() || undefined;
    if (element instanceof HTMLStyleElement) {
      sources.push({ text: element.textContent ?? "", baseUrl: sourceUrl, media });
      continue;
    }
    if (!(element instanceof HTMLLinkElement)) continue;
    const href = element.getAttribute("href");
    const rel = element.getAttribute("rel") ?? undefined;
    if (href === null || !isStylesheetLink({ rel, href, disabled: element.hasAttribute("disabled") })) continue;
    const url = new URL(link(new URL(href, sourceUrl)));
    const text = await readStyleSheet(url);
    if (text !== undefined) sources.push({ text, baseUrl: url, media });
  }
  return sources;
}

function sanitizeAndResolve(source: Document, sourceUrl: URL, link: LinkResource): void {
  for (const element of Array.from(source.querySelectorAll(removedElements))) element.remove();

  for (const element of Array.from(source.querySelectorAll("*"))) {
    for (const attribute of Array.from(element.attributes)) {
      const { name, value } = attribute;
      switch (attributeAction(element.localName, name, value)) {
        case "remove":
          element.removeAttribute(name);
          break;
        case "load":
          element.setAttribute(name, resolveReference(value, sourceUrl, link));
          break;
        case "navigate":
          element.setAttribute(name, isLinkTarget(element.localName, name) ? inertLinkTarget : resolveReference(value, sourceUrl));
          break;
        case "srcset":
          element.setAttribute(name, resolveSrcset(value, sourceUrl, link));
          break;
        case "style":
          element.setAttribute(name, resolveInlineStyleUrls(value, sourceUrl, link));
          break;
        case "keep":
          break;
      }
    }
    // Keep design controls out of keyboard focus. Pointer focus is cancelled by the inert listeners.
    if (element.matches(focusableSelector)) element.setAttribute("tabindex", "-1");
    element.removeAttribute("contenteditable");
    prepareScreenLink(element);
    // A large page shows hundreds of images. Decoding them must not block the canvas.
    if (element.localName === "img" && !element.hasAttribute("decoding")) element.setAttribute("decoding", "async");
  }
}

function createDocumentCopy(source: Document): HTMLElement {
  const html = document.createElement("ad-html");
  copyAttributes(source.documentElement, html);
  html.setAttribute("data-ad-root", "");
  const body = document.createElement("ad-body");
  if (source.body) {
    copyAttributes(source.body, body);
    for (const child of Array.from(source.body.childNodes)) body.append(document.importNode(child, true));
  }
  html.append(body);
  return html;
}

function copyAttributes(from: Element, to: Element): void {
  for (const attribute of Array.from(from.attributes)) to.setAttribute(attribute.name, attribute.value);
}

/**
 * A standalone page paints the root or body background across the whole viewport.
 * The screen element plays the viewport, so it takes that background colour.
 */
function propagateCanvasBackground(screen: HTMLElement): void {
  const html = screen.querySelector("ad-html");
  const body = html?.querySelector(":scope > ad-body");
  if (!html || !body) return;
  const transparent = (element: Element): boolean => {
    const style = getComputedStyle(element);
    return style.backgroundColor === "rgba(0, 0, 0, 0)" && style.backgroundImage === "none";
  };
  const origin = transparent(html) ? body : html;
  const color = getComputedStyle(origin).backgroundColor;
  if (color !== "rgba(0, 0, 0, 0)") screen.style.backgroundColor = color;
}
