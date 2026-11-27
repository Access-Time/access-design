# Screen rendering approach and limits

Status: tested for one screen (ticket 01). Sizing rules are final (ticket 02, see [screen-sizing.md](screen-sizing.md)). Discovery, pages, and placement are in [pages-and-placement.md](pages-and-placement.md) (ticket 03). Canvas appearance, gestures, and the prototype comparison are in [canvas.md](canvas.md) (ticket 04). Live updates are in [live-updates.md](live-updates.md) (ticket 05).

## Approach: direct DOM with scoped CSS

The viewer renders each screen as real DOM in the viewer document. It does not use iframes or shadow roots.

Reasons:

- An iframe is a separate document. Hit testing from the viewer document returns the `<iframe>` element. T3 Code annotations selected that wrapper in the earlier prototype.
- A shadow root retargets `document.elementFromPoint()` and events to the shadow host, which is also a wrapper. Chromium also ignores `@font-face` rules inside shadow trees.
- Direct DOM gives ordinary browser hit testing on internal headings and buttons.

## How one screen is rendered

The code is in `src/viewer/rendering/`.

1. The viewer fetches the HTML source from `/design/<path>` and parses it with `DOMParser`. Scripts do not run.
2. The `<title>` gives the screen name, with a readable filename as a fallback. Each frame dimension resolves from `access-design-width` or `access-design-height` metadata, then the authored CSS size of the root or body, then 1920 × 1080. Invalid or duplicate metadata shows diagnostics. [screen-sizing.md](screen-sizing.md) has the complete rules.
3. `<link rel="stylesheet">` and `<style>` elements are read in document order. Linked sheets and `@import` sheets are fetched from the design folder. The `media` attribute and `@import` media, `supports()`, and `layer()` conditions are kept.
4. The browser's own CSS parser reads each sheet in an inert document. Then the renderer rewrites the parsed rules:
   - `html` and `body` type selectors become `ad-html` and `ad-body`. `:root` (and a top-level `:scope`) becomes `[data-ad-root]`. Specificity stays the same.
   - Relative `url()` values resolve against the sheet that contains them.
   - Style rules, including `@media`, `@supports`, `@layer` blocks, and nesting, go inside `@scope ([data-ad-screen="<path>"])`.
   - Document-wide rules cannot be scoped. These rules are hoisted unscoped: `@font-face`, `@keyframes`, `@layer` statements, `@property`, `@counter-style`, `@font-feature-values`, `@page`, `@namespace`.
5. The source `<html>` and `<body>` are copied into `<ad-html data-ad-root>` and `<ad-body>`, with their attributes. Body children are imported as real elements.
6. Active content is removed from the copy. This includes `script`, `noscript`, `iframe`, `frame`, `object`, `embed`, `base`, `meta`, `link`, `style`, `on*` attributes, `srcdoc`, `autofocus`, `contenteditable`, and `javascript:` URLs. Relative `src`, `href`, `srcset`, `poster`, `action`, and inline `style` URLs resolve against the HTML file.
7. The screen element `[data-ad-screen]` acts as the viewport:
   - `all: initial` stops inherited viewer styles.
   - `position: relative` and `contain: layout paint` make it the containing block for absolute and fixed elements.
   - `overflow: clip` clips content to the frame.
   - A white default canvas is used. The root or body background colour is copied to the screen element, as a browser would paint it across the viewport.
   - Browser defaults for `html` and `body` (`display`, `margin: 8px`) are in the lowest cascade layer, so any author rule overrides them. `ad-html` uses `display: flow-root`, because a real root element always starts a block formatting context. Body margins therefore stay inside the root box.
8. Viewer CSS is wrapped in `@scope (:root) to ([data-ad-screen])`, so it stops at every screen.
9. Interactions are inert. Capture listeners on the screen element cancel the default action of `click`, `auxclick`, `dblclick`, `mousedown`, `submit`, and `dragstart`. They do not stop propagation, so feedback tools and canvas gestures still get every event. Focusable elements get `tabindex="-1"`. The renderer does not use the `inert` attribute, because inert elements are excluded from hit testing.

The source files are only read. The local process has no write routes. Resource responses use `Cache-Control: no-store`. Resource URLs in the rendered copy carry a per-file version query (`?ad-v=<n>`), so a changed image or font is fetched again (see [live-updates.md](live-updates.md)). Links (`<a href>`, `action`, `formaction`, `cite`, `longdesc`) are resolved but not versioned.

A stylesheet or `@import` that does not exist (404) is skipped, as a browser skips it. A stylesheet that exists but cannot be read makes the screen load fail, so a live update keeps the shown version.

## Verified behaviour

The Playwright suite runs `npm test`. It starts the built CLI against a disposable design folder and drives Chromium. It verifies these results:

- A missing folder gives a nonzero exit and a clear message, and no files are created. A busy port gives a nonzero exit with a `--port` hint and leaves the other process running. This includes a program that listens on all interfaces: on macOS, Node.js could otherwise bind 127.0.0.1 beside it and take its loopback connections, so the CLI first checks whether the loopback port accepts connections. An existing folder is served on a loopback URL and the process stops cleanly.
- The title, explicit dimensions, linked CSS, `@import`, a local image (as `<img>` and as a CSS background), and a local WOFF2 font all work. No request fails. A conflicting `workspace.json` is ignored and never requested.
- **Fidelity:** element boxes and computed styles (font, size, colour, margins, padding, outline, background, box sizing) match the same file opened directly in the browser at the frame size. This includes `rem` and `em` sizes and font-size inheritance from browser defaults. The `rem` match holds only while the screen keeps the default root font size (see the `rem` limit below).
- **Isolation:** broad screen rules (`*`, `html`, `body`, `div`, `figure`, `figcaption`, …) do not change the viewer label or the viewer background. Viewer styles do not change the screen, as the fidelity comparison shows.
- **Targeting:** `document.elementFromPoint()` at the centre of an internal `<h1>` and `<button>` returns those elements, not a wrapper. This still holds inside the final canvas frames after pan, zoom, and focus, and a click without movement reaches the internal element (`tests/canvas.spec.ts`).
- **Inert:** clicks on a link, a submit button, a checkbox, and an inline `onclick` button, and typing into a text field, cause no navigation, no request, no state change, and no script run. Playwright's actionability checks confirm that each internal element received the pointer event.
- Design-folder bytes are unchanged after viewing, clicking, and reloading.

Mutation checks confirmed that the tests fail in each of these cases: the `all: initial` reset is removed, the `@scope` wrapper is removed, or the inert listeners are disabled.

In the T3 Code preview (Electron 44, Chrome 152), the sample screen rendered with its font and image. `elementFromPoint` returned the internal `H1` and `BUTTON`. The preview accessibility tree exposed internal nodes (heading, button, link, checkbox) with their own refs. Clicks through the preview on the button and link did not navigate.

**Not verified:** the T3 Code feedback attachment flow, in which a person picks an element in the preview and attaches it to a chat message. The agent tools cannot drive that picker. A person must confirm it in T3 Code:

1. Run `npm run build`, then `node dist/cli/main.js skills/access-design/example/.design`.
2. Open the printed loopback URL in the T3 Code preview.
3. Use the T3 Code element picker on an internal heading (`<h1>`) of a screen. Attach it to a chat message.
4. Do the same for an internal `<button>`.
5. Confirm that each attachment names the internal element, not the `[data-ad-screen]` frame or a canvas wrapper.
6. Record the result, the T3 Code version, and the date in this section and in `docs/acceptance.md`.

## Support limits

These limits follow from sharing one document with the viewer. Record new findings here.

- **Viewport-relative CSS:** `vw`, `vh`, `dvh`, viewport media queries, and `@container` queries without a declared container use the viewer window, not the screen frame. Authors should use explicit CSS sizes.
- **`rem`:** this unit resolves against the viewer root font size, which the viewer keeps at the browser default (16px). A screen's own `html { font-size }` does not change `rem` for that screen. The approved prototype sets `:root { font-size: 12px }`. The production viewer must not do this (see the comment in `src/viewer/styles.css`).
- **Document-wide names:** `@font-face` family names, `@keyframes` names, `@property` names, `@counter-style` names, and cascade layer names are global. Two screens that define the same name with different content will conflict. Element IDs are also document-wide, so duplicate IDs across screens can conflict for `url(#id)`, `<label for>`, and `aria-*` references.
- **Custom properties:** `all: initial` does not reset custom properties. Viewer custom properties on ancestors of a screen would leak into it. The viewer must not define them there.
- **`*` and the root:** `*` matches `ad-html` and its descendants, as it matches `<html>` in a page. Selectors that use `:host`, `::part`, or a top-level `&` are not rewritten.
- **Rules inside conditional groups:** `@font-face` or `@keyframes` inside `@media` or `@supports` stay inside the screen's `@scope`. Browser support for that position is not verified.
- **Head content:** only body content renders. `<base>`, `<meta http-equiv>`, and head scripts are ignored.
- **Background propagation:** only the background colour is copied to the screen element. Root background images do not cover the whole frame unless the root element fills it.
- **Overflow propagation:** `overflow` on `html` or `body` applies to that element, not to the frame. The frame always clips and never scrolls.
- **Document mode:** screens render in the viewer's standards mode. A source without `<!doctype html>` renders in quirks mode when opened alone, so its layout can differ.
- **Scripts:** scripts never run. Screens that build their DOM with JavaScript render without that content.
- **Browser support:** CSS `@scope` and constructable stylesheets are required (Chromium 118+ and Safari 17.4+; Firefox support was not checked). Only Chromium is tested.
- **Static resource checks:** `url()` rewriting expects browser-serialized CSS (`url("…")`). `image-set()` URLs are handled by the same path. URLs in other CSS functions are not rewritten. `access-design validate` checks the same local references without a browser. [validation.md](validation.md) lists its exact coverage.
