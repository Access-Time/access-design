import { focusableSelector, makeInteractionsInert } from "./inertInteractions";
import { designPathOf } from "../lib/screenSourceUrl";
import { resolveInlineStyleUrls, resolveReference, resolveSrcset, cssString, type LinkResource } from "./resourceUrls";
import { installScreenBaseStyles, screenAttribute } from "./screenBaseStyles";
import {
  readScreenMetadata,
  type PartialScreenSize,
  type ScreenHead,
  type ScreenMetadata,
} from "../../design/screenMetadata";
import { removedElementNames } from "../../design/removedElements";
import { readAuthoredCssSize } from "./authoredCssSize";
import { buildScreenStyleSheet, collectScreenCss, fetchText, type CssSource } from "./screenStyles";

/** A screen whose source, styles, and resources are loaded and ready to mount. */
export interface PreparedScreen extends ScreenMetadata {
  /**
   * Design-folder paths that this version was built from: the HTML source and
   * every stylesheet, image, font, and other resource it references, including
   * references to files that do not exist yet. A change to one of them makes
   * the version out of date.
   */
  dependencies: ReadonlySet<string>;
  /** Renders the screen into `host`. */
  mount(host: HTMLElement): MountedScreen;
}

export interface MountedScreen {
  /** The authored CSS root size, read once styles apply. See `readAuthoredCssSize`. */
  cssSize: PartialScreenSize;
  /** Removes the screen and its styles from the viewer document. */
  remove(): void;
}

const removedElements = removedElementNames.join(", ");

/**
 * Query parameter that carries the version of a design-folder resource, such
 * as `?ad-v=3`. After a file changes, its URL changes, so the browser fetches
 * the new image or font instead of reusing a copy of the earlier version.
 * The local process ignores the query.
 */
const versionParameter = "ad-v";
const urlAttributes = ["src", "href", "xlink:href", "poster", "action", "formaction", "background", "cite", "longdesc"];
const srcsetAttributes = ["srcset", "imagesrcset"];

/**
 * Loads one HTML screen and prepares a rendered copy for the viewer document.
 *
 * The copy is real DOM in the viewer document, not an iframe. Browser hit testing
 * and feedback tools therefore reach internal elements directly. Source files are
 * only read.
 */
export async function prepareScreen(
  sourceUrl: URL,
  screenPath: string,
  versionOf: (path: string) => number = () => 0,
): Promise<PreparedScreen> {
  const source = await readSource(sourceUrl, screenPath);
  const metadata = readScreenMetadata(readScreenHead(source), fileNameOf(screenPath));

  const dependencies = new Set([screenPath]);
  const link: LinkResource = (url) => {
    const dependency = designPathOf(url);
    if (dependency === undefined) return url.href;
    dependencies.add(dependency);
    const versioned = new URL(url);
    versioned.searchParams.set(versionParameter, String(versionOf(dependency)));
    return versioned.href;
  };
  const css = await collectScreenCss(await readCssSources(source, sourceUrl, link), link);
  sanitizeAndResolve(source, sourceUrl, link);

  return {
    ...metadata,
    dependencies,
    mount(host) {
      installScreenBaseStyles();
      const screen = document.createElement("div");
      screen.setAttribute(screenAttribute, screenPath);

      const sheet = new CSSStyleSheet();
      sheet.replaceSync(buildScreenStyleSheet(css, `[${screenAttribute}=${cssString(screenPath)}]`));
      document.adoptedStyleSheets = [...document.adoptedStyleSheets, sheet];

      screen.append(createDocumentCopy(source));
      host.append(screen);
      propagateCanvasBackground(screen);
      const restoreInteractions = makeInteractionsInert(screen);

      return {
        cssSize: readAuthoredCssSize(screen),
        remove() {
          restoreInteractions();
          screen.remove();
          document.adoptedStyleSheets = document.adoptedStyleSheets.filter((adopted) => adopted !== sheet);
        },
      };
    },
  };
}

/**
 * Reads only the name, explicit dimensions, and diagnostics of a screen,
 * without its styles or resources. Navigation uses it for screens that are
 * not rendered.
 */
export async function loadScreenMetadata(sourceUrl: URL, screenPath: string): Promise<ScreenMetadata> {
  const source = await readSource(sourceUrl, screenPath);
  return readScreenMetadata(readScreenHead(source), fileNameOf(screenPath));
}

/**
 * Fetches and parses a screen source. A source that is missing, unreadable,
 * or empty throws, so the caller keeps the version it shows. An editor that
 * truncates a file before it writes the new text leaves it empty for a moment.
 * Other incomplete text that still parses cannot be recognized.
 */
async function readSource(sourceUrl: URL, screenPath: string): Promise<Document> {
  let sourceText: string | undefined;
  try {
    sourceText = await fetchText(sourceUrl);
  } catch (error) {
    throw new Error(`Could not load ${screenPath}.`, { cause: error });
  }
  if (sourceText === undefined) throw new Error(`Could not load ${screenPath}.`);
  if (sourceText.trim() === "") throw new Error(`${screenPath} is empty. It may still be being written.`);
  return new DOMParser().parseFromString(sourceText, "text/html");
}

function fileNameOf(screenPath: string): string {
  return screenPath.split("/").pop() ?? screenPath;
}

/** Collects the head facts that the shared metadata rules read. */
function readScreenHead(source: Document): ScreenHead {
  return {
    title: source.title,
    meta: Array.from(source.querySelectorAll("meta[name]"), (meta) => ({
      name: meta.getAttribute("name") ?? "",
      content: meta.getAttribute("content"),
    })),
  };
}

/** Collects `<link rel="stylesheet">` and `<style>` sources in document order. */
async function readCssSources(source: Document, sourceUrl: URL, link: LinkResource): Promise<CssSource[]> {
  const sources: CssSource[] = [];
  for (const element of Array.from(source.querySelectorAll("link, style"))) {
    const media = element.getAttribute("media")?.trim() || undefined;
    if (element instanceof HTMLStyleElement) {
      sources.push({ text: element.textContent ?? "", baseUrl: sourceUrl, media });
      continue;
    }
    if (!(element instanceof HTMLLinkElement)) continue;
    const rel = element.relList;
    const href = element.getAttribute("href");
    if (!rel.contains("stylesheet") || rel.contains("alternate") || element.disabled || !href) continue;
    const url = new URL(link(new URL(href, sourceUrl)));
    const text = await fetchText(url);
    if (text !== undefined) sources.push({ text, baseUrl: url, media });
  }
  return sources;
}

/** Attributes that navigate or describe rather than load a resource. */
const navigationAttributes = ["action", "formaction", "cite", "longdesc"];

/**
 * Removes active content and resolves relative references against the source
 * file. References that the copy loads pass through `link`.
 */
function sanitizeAndResolve(source: Document, sourceUrl: URL, link: LinkResource): void {
  for (const element of Array.from(source.querySelectorAll(removedElements))) element.remove();

  for (const element of Array.from(source.querySelectorAll("*"))) {
    for (const attribute of Array.from(element.attributes)) {
      const name = attribute.name.toLowerCase();
      const value = attribute.value;
      if (name.startsWith("on") || name === "srcdoc" || name === "autofocus") {
        element.removeAttribute(attribute.name);
      } else if (urlAttributes.includes(name)) {
        if (/^\s*javascript:/i.test(value)) element.removeAttribute(attribute.name);
        else element.setAttribute(attribute.name, resolveReference(value, sourceUrl, loads(element, name) ? link : undefined));
      } else if (srcsetAttributes.includes(name)) {
        element.setAttribute(attribute.name, resolveSrcset(value, sourceUrl, link));
      } else if (name === "style") {
        element.setAttribute(attribute.name, resolveInlineStyleUrls(value, sourceUrl, link));
      }
    }
    // Keep design controls out of keyboard focus. Pointer focus is cancelled by the inert listeners.
    if (element.matches(focusableSelector)) element.setAttribute("tabindex", "-1");
    element.removeAttribute("contenteditable");
  }
}

/** True when the attribute makes the browser load a resource, as `src` does, rather than name a link target. */
function loads(element: Element, attributeName: string): boolean {
  if (navigationAttributes.includes(attributeName)) return false;
  const isLink = element.localName === "a" || element.localName === "area";
  return !(isLink && (attributeName === "href" || attributeName === "xlink:href"));
}

/** Copies the source `<html>` and `<body>` into stand-in elements that screen CSS targets. */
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
