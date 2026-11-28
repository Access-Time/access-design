# HTML design canvas prototype

A local viewer for a folder of HTML designs. The prototype shows how an agent can edit files while a person views the results on a canvas.

## Run

From this directory:

```sh
python3 serve.py --port 4174
```

Open http://localhost:4174 in T3 Code's preview. Python 3 is the only dependency.

## Canvas and pages

- The floating Pages panel reflects folders inside `.design/screens/`.
- A folder named `library` is an ordinary page. It is not an application feature or a required folder.
- Nested folders and empty folders appear in navigation. A parent includes its descendant screens.
- HTML files directly inside `screens/` appear under Uncategorized.
- Choose a page to see its screens. Choose a screen name to focus it.
- Collapse the floating panel with its header button.
- Drag the background to pan. Drag a screen header to arrange screens.
- Use the floating zoom controls or Fit. The toolbar has only zoom out, the zoom percentage, zoom in, and Fit.
- Dragging works directly. Drag the canvas or a screen body to pan; drag a screen header to arrange it.

There is no mode selection, comment interface, project badge, font manager, reload button, separate Screens/Library switcher, source editor, or interaction mode. Design elements remain real DOM targets, but clicks and form submission do not run the sample application.

## Folder model

```text
.design/
  screens/
    booking/
      choose.html
      reserve.html
    confirmation/
      confirmed.html
    library/              An ordinary folder, named by its author
      foundations.html
  shared/
    theme.css
  fonts/                  Font files referenced by HTML/CSS
  workspace.json          Optional names, positions, and viewport sizes
```

The folder structure defines pages. HTML files define screens. Metadata is not a screen registry and does not define categories. Files added, moved, or deleted on disk change the view automatically. New screens use a default viewport and position until layout metadata is supplied or saved.

## Live updates

The local server checks `.design/` every 0.4 seconds. It sends a server-sent event when file or folder metadata changes. The browser then reads the updated source snapshot and redraws the affected view. No reload button is required.

HTML, CSS, fonts, new pages, removed files, and empty folders trigger updates. The canvas keeps its current pan, zoom, and selection. Selecting a different page explicitly fits its screens. If the active page is removed, the view returns to All pages.

The viewer keeps the last valid view while a metadata file is temporarily incomplete, then retries.

The current experiment renders HTML directly inside the viewer document, without iframes or shadow roots. Each screen gets an `@scope` CSS boundary. The viewer's own styles stop at those boundaries. The renderer reads local linked and inline styles, resolves relative resource URLs from the source file, and inserts the parsed design DOM. Scripts, embedded documents, and inline event handlers are removed from the rendered copy. Click navigation and form submission are suppressed. Source files stay unchanged.

Headings, buttons, and other design elements are now available to normal browser hit testing. This removes the previous iframe and `pointer-events: none` boundary. T3 Code's annotation picker still needs user validation; browser hit testing alone does not establish that the full annotation flow works.

Static resources use `Cache-Control: no-store` so rapid changes do not show stale cached fonts or images.

## Fonts and assets

Put fonts in `.design/fonts/`, then reference them from the design CSS. There is no upload or font-selection control.

For example, from `shared/theme.css`:

```css
@font-face {
  font-family: "Project Sans";
  src: url("../fonts/project-sans.woff2") format("woff2");
  font-weight: 400;
  font-style: normal;
}
body {
  font-family: "Project Sans", sans-serif;
}
```

Direct rendering resolves local CSS resource paths to real design folder URLs. The standalone build embeds local WOFF2, WOFF, TTF, and OTF files for stylesheet font references. Standalone rendering does not implement arbitrary image or asset embedding.

## Source comments

The viewer does not create, parse, display, or resolve comments. Authors can use ordinary HTML comments to explain design behavior. Existing comments, including old `design-note` metadata, stay unchanged in the design files.

## Saving positions

Screen positions save to workspace metadata. Source content tokens prevent stale browser saves from overwriting newer agent changes. On a conflict, the viewer reads the latest source and asks the user to drag the screen again. Queued stale writes are cancelled. If a connection drops, unsaved layout state stays in the browser and is retried when the connection returns.

Only existing discovered HTML/CSS/JSON files and workspace metadata can be saved. Dragging changes only workspace metadata; it does not rewrite design HTML. The viewer does not create pages or manage assets. Pan, zoom, and collapsed-panel state are session state.

## Standalone version

`viewer.template.html` is the viewer source. After editing it, run:

```sh
python3 build.py
```

`index.html` is the generated self-contained fallback. Opening it directly uses embedded example sources and in-memory changes. Live updates and file saving require the local server. It does not provide export/import or font upload controls.

The old separate comments JSON remains as `legacy-comments.json` outside `.design/` for historical reference. The current viewer does not read it.

## Verification and limits

JavaScript syntax and Python compilation checks passed. Browser smoke checks verified live HTML/CSS changes, a page added and removed on disk, font-file changes, and normal relative font loading. No manual reload was invoked during the live checks. Pan, zoom, and selection were retained. Earlier versions also checked note saves and draft recovery; those comment features have since been removed. Temporary files and verification edits were removed afterward.

This is a throwaway prototype with no automated test suite. It has no multi-user collaboration engine or reusable component system. Large workspaces and file-watcher scalability have not been measured. The server scans file metadata and refreshes visible HTML frames on each change.

The prototype originated in a scratch workspace. It is now retained as a design reference in the access-design Git repository. The implementation remains throwaway code.

Final snapshot review: Standards PASS and Spec PASS. Both reviews inspected the complete artifact snapshot without a Git baseline. Browser checks were run by the implementation agent.

## Simplified controls verification

JavaScript syntax checks passed. A real browser drag over a screen body changed canvas pan without changing screen positions. Zoom in and Fit worked, the live stream stayed connected, and the toolbar contained only Zoom out, Zoom in, and Fit buttons. Comment/tool-mode UI and their JavaScript handlers were removed. Existing source comments were left untouched.

## Direct DOM experiment

The prior iframe template is retained as `iframe-viewer.reference.html`. To return to that reference, copy it over `viewer.template.html` and run `python3 build.py`.

This is a prototype of targeting behavior, not a complete replacement for browser document isolation. CSS `@scope` support is required. Root-relative units (`rem`), viewport units, and viewport media queries use the viewer's browser context rather than a separate screen viewport. CSS imports, externally hosted stylesheet links, and `srcset` rewriting are not implemented. Authored IDs, font-family names, and animation names can collide across screens. These limits should be evaluated before choosing this architecture.

Verification: the page contains zero iframes. Browser hit testing returns the actual H1 and button nodes. Per-screen main padding remains distinct (24px versus 35px 40px), while the viewer retains its own font. A real drag starting on a design heading pans without moving frames. A temporary local font appeared through live CSS updates and loaded correctly; verification files were removed. The Pages panel still toggles without changing pan or zoom. Annotation attachment itself has not been tested by the agent.

## Icons

Navigation and zoom controls use official Lucide SVG icons, bundled in `vendor/lucide/`. Their ISC/MIT notices are retained in that directory and embedded in the standalone viewer. No icon font or CDN request is required.
