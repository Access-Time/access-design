import type { EmbeddedFiles } from "@access-design/shared/entryDocument";
import { screenLinkAttribute } from "@access-design/shared/screenLinks";
import { focusableSelector, hasInteractiveRole, makeInteractionsInert } from "./inertInteractions";
import { designPathOf, embeddedDesignUrl } from "../lib/designResourceUrl";
import { fetchWithRetry } from "../lib/fetchWithRetry";
import { resolveInlineStyleUrls, resolveReference, resolveSrcset, type LinkResource } from "./resourceUrls";
import {
  flashScreenLinksAttribute,
  installScreenBaseStyles,
  screenAttribute,
  studioScreenLinkAttribute,
  unavailableScreenLinkAttribute,
} from "./screenBaseStyles";
import {
  readScreenMetadata,
  type PartialScreenSize,
  type ScreenHead,
  type ScreenMetadata,
} from "@access-design/shared/screenMetadata";
import { removedElementNames } from "@access-design/shared/removedElements";
import { attributeAction, isStylesheetLink } from "@access-design/shared/resourceRules";
import { readAuthoredCssSize } from "./authoredCssSize";
import { collectScreenCss, fetchText, type CssSource, type ReadStyleSheet, type ScreenCss } from "./screenStyles";
import { adoptScreenStyles, screenStylesAttribute } from "./screenStyleSheets";

export interface PreparedScreen extends ScreenMetadata {
  /** Track missing resources too, so creating them later triggers a reload. */
  dependencies: ReadonlySet<string>;
  mount(host: HTMLElement): MountedScreen;
}

export interface MountedScreen {
  cssSize: PartialScreenSize;
  remove(): void;
}

const removedElements = removedElementNames.join(", ");

/** Version resource URLs to bypass cached images and fonts after edits. */
const versionParameter = "ad-v";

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
 * Rejects with a `ScreenLoadError`. `readStyleSheet` reads each linked and
 * imported stylesheet at its versioned URL.
 */
export async function prepareScreen(
  sourceUrl: URL,
  screenPath: string,
  versionOf: (path: string) => number = () => 0,
  readStyleSheet: ReadStyleSheet = fetchText,
  embeddedFiles?: EmbeddedFiles,
): Promise<PreparedScreen> {
  const dependencies = new Set([screenPath]);
  const link: LinkResource = (url) => {
    if (embeddedFiles) {
      const path = designPathOf(url, embeddedDesignUrl);
      const asset = path !== undefined && Object.hasOwn(embeddedFiles.assets, path) ? embeddedFiles.assets[path] : undefined;
      return asset === undefined ? url.href : asset + url.hash;
    }
    const dependency = designPathOf(url);
    if (dependency === undefined) return url.href;
    dependencies.add(dependency);
    const versioned = new URL(url);
    versioned.searchParams.set(versionParameter, String(versionOf(dependency)));
    return versioned.href;
  };
  let source: Document, metadata: ScreenMetadata, css: ScreenCss[];
  try {
    const html = embeddedFiles
      ? embeddedText(embeddedFiles, sourceUrl)
      : await loadScreenSource(sourceUrl, screenPath);
    if (html === undefined) throw new Error(`The export does not contain ${screenPath}.`);
    const read = embeddedFiles ? (url: URL) => readEmbeddedStyleSheet(embeddedFiles, url) : readStyleSheet;
    source = new DOMParser().parseFromString(html, "text/html");
    metadata = readScreenMetadata(readScreenHead(source), screenPath.slice(screenPath.lastIndexOf("/") + 1));
    css = await collectScreenCss(await readCssSources(source, sourceUrl, link, read), link, read);
    sanitizeAndResolve(source, sourceUrl, link);
  } catch (error) {
    throw new ScreenLoadError(error, dependencies);
  }

  return {
    ...metadata,
    dependencies,
    mount(host) {
      installScreenBaseStyles();
      const screen = document.createElement("div");
      screen.setAttribute(screenAttribute, screenPath);

      screen.append(createDocumentCopy(source));
      // Shared sheets are counted, so adopt them only after the copy that could fail.
      const styles = adoptScreenStyles(css, embeddedFiles !== undefined);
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

function embeddedText(files: EmbeddedFiles, url: URL): string | undefined {
  const path = designPathOf(url, embeddedDesignUrl);
  return path !== undefined && Object.hasOwn(files.text, path) ? files.text[path] : undefined;
}

async function readEmbeddedStyleSheet(files: EmbeddedFiles, url: URL): Promise<string | undefined> {
  if (url.protocol === "data:") return (await fetch(url)).text();
  return embeddedText(files, url);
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

async function loadScreenSource(url: URL, screenPath: string): Promise<string> {
  const response = await fetchWithRetry(url, { cache: "no-store" });
  if (!response.ok) throw new Error(`Could not load ${screenPath}.`);
  const text = await response.text();
  if (text.trim() === "") throw new Error(`${screenPath} is empty. It may still be being written.`);
  return text;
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
          element.setAttribute(name, resolveReference(value, sourceUrl));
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

/**
 * Screen links stay in keyboard focus so a reviewer can follow them.
 * The design cannot set the Studio states itself.
 */
function prepareScreenLink(element: Element): void {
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
