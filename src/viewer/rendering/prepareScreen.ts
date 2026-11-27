import { focusableSelector, makeInteractionsInert } from "./inertInteractions";
import { resolveInlineStyleUrls, resolveReference, resolveSrcset, cssString } from "./resourceUrls";
import { installScreenBaseStyles, screenAttribute } from "./screenBaseStyles";
import {
  readScreenMetadata,
  type PartialScreenSize,
  type ScreenHead,
  type ScreenMetadata,
} from "../../design/screenMetadata";
import { readAuthoredCssSize } from "./authoredCssSize";
import { buildScreenStyleSheet, collectScreenCss, fetchText, type CssSource } from "./screenStyles";

/** A screen whose source, styles, and resources are loaded and ready to mount. */
export interface PreparedScreen extends ScreenMetadata {
  /** Renders the screen into `host`. */
  mount(host: HTMLElement): MountedScreen;
}

export interface MountedScreen {
  /** The authored CSS root size, read once styles apply. See `readAuthoredCssSize`. */
  cssSize: PartialScreenSize;
  /** Removes the screen and its styles from the viewer document. */
  remove(): void;
}

/** Elements that would load other documents, run code, or change how the viewer resolves URLs. */
const removedElements = "script, noscript, iframe, frame, frameset, object, embed, portal, base, meta, link, style";
const urlAttributes = ["src", "href", "xlink:href", "poster", "action", "formaction", "background", "cite", "longdesc"];
const srcsetAttributes = ["srcset", "imagesrcset"];

/**
 * Loads one HTML screen and prepares a rendered copy for the viewer document.
 *
 * The copy is real DOM in the viewer document, not an iframe. Browser hit testing
 * and feedback tools therefore reach internal elements directly. Source files are
 * only read.
 */
export async function prepareScreen(sourceUrl: URL, screenPath: string): Promise<PreparedScreen> {
  const sourceText = await fetchText(sourceUrl);
  if (sourceText === undefined) throw new Error(`Could not load ${screenPath}.`);
  const source = new DOMParser().parseFromString(sourceText, "text/html");
  const metadata = readScreenMetadata(readScreenHead(source), fileNameOf(screenPath));

  const css = await collectScreenCss(await readCssSources(source, sourceUrl));
  sanitizeAndResolve(source, sourceUrl);

  return {
    ...metadata,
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
  const sourceText = await fetchText(sourceUrl);
  if (sourceText === undefined) throw new Error(`Could not load ${screenPath}.`);
  const source = new DOMParser().parseFromString(sourceText, "text/html");
  return readScreenMetadata(readScreenHead(source), fileNameOf(screenPath));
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
async function readCssSources(source: Document, sourceUrl: URL): Promise<CssSource[]> {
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
    const url = new URL(href, sourceUrl);
    const text = await fetchText(url);
    if (text !== undefined) sources.push({ text, baseUrl: url, media });
  }
  return sources;
}

/** Removes active content and resolves relative references against the source file. */
function sanitizeAndResolve(source: Document, sourceUrl: URL): void {
  for (const element of Array.from(source.querySelectorAll(removedElements))) element.remove();

  for (const element of Array.from(source.querySelectorAll("*"))) {
    for (const attribute of Array.from(element.attributes)) {
      const name = attribute.name.toLowerCase();
      const value = attribute.value;
      if (name.startsWith("on") || name === "srcdoc" || name === "autofocus") {
        element.removeAttribute(attribute.name);
      } else if (urlAttributes.includes(name)) {
        if (/^\s*javascript:/i.test(value)) element.removeAttribute(attribute.name);
        else element.setAttribute(attribute.name, resolveReference(value, sourceUrl));
      } else if (srcsetAttributes.includes(name)) {
        element.setAttribute(attribute.name, resolveSrcset(value, sourceUrl));
      } else if (name === "style") {
        element.setAttribute(attribute.name, resolveInlineStyleUrls(value, sourceUrl));
      }
    }
    // Keep design controls out of keyboard focus. Pointer focus is cancelled by the inert listeners.
    if (element.matches(focusableSelector)) element.setAttribute("tabindex", "-1");
    element.removeAttribute("contenteditable");
  }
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
