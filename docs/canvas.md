# Canvas appearance, pan, zoom, and Fit

Status: implemented and tested in ticket 04. The viewer matches the approved prototype (`.james/html-design-canvas/docs/design/reference/`). Placement rules are in [pages-and-placement.md](pages-and-placement.md). Rendering is in [rendering.md](rendering.md).

## Appearance

The viewer copies the prototype's CSS rule by rule into `src/viewer/styles.css`:

- A full-window pale gray surface (`#f3f4f6`) with a 24px dot grid.
- A white floating Pages panel at the top left: 216px wide, 10px radius, a soft shadow, and a 42px header with a Lucide `panel-left` button and the title **Pages**.
- Lucide `layout-grid`, `folder`, and `file-text` icons on navigation rows. The chosen page has a blue tint. The focused screen row is blue.
- Each screen has a 33px label row: the name on the left and the resolved size (for example `360 × 700`) on the right. The screen body has a 1px outline. A focused screen has a 2px blue outline and a blue name.
- Page labels sit 38px above their screens. As in the prototype, they show only when All pages is chosen.
- A floating bottom toolbar: zoom out, the zoom percentage, zoom in, and Fit.

The Lucide icon shapes are copied from the prototype's vendored SVG files into `src/viewer/components/LucideIcon/`, with the Lucide license.

### Deliberate differences from the prototype

| Prototype | Viewer | Reason |
| --- | --- | --- |
| `:root { font-size: 12px }` | 12px on `body`; the root stays 16px | Screens resolve `rem` against the root. All viewer rules use px, so the chrome looks the same. |
| Custom properties on `:root` | Literal values | `all: initial` does not reset custom properties, so they would leak into screens. |
| "No screens in this category." | "No screens on this page." | The glossary names folders pages and avoids "category". The style is the same. |
| A page label can wrap at every space | Page labels stay on one line | A nested title such as "Booking / Mobile" would otherwise break onto three lines. The sample has no nested pages, so the comparison cannot show this. |
| Root-level screens have no canvas label | Root-level screens are labelled "Uncategorized" | The canvas uses the same name as navigation. The sample has no root-level screens. |
| No diagnostics or load errors | Diagnostics in small red text below the screen body; a load error inside a fallback-size body | The label row keeps its 33px height, so placement and Fit stay correct. |
| Header drag moves a screen and saves layout | No screen dragging | The product is read-only. Every drag pans. |
| Keeps historical coordinates when a page is chosen | Places the shown screens from the origin again | Placement is derived (ticket 03). Fit and focus give the same on-screen result. |

### Known renderer difference inside screens

Below a screen's content, the prototype shows the white frame body. The viewer shows the body background colour, as a browser window does (see [rendering.md](rendering.md), "Background propagation"). In the Common Ground sample, this is a strip of `#fafbf8` instead of white at the bottom of the three mobile screens. The largest channel difference is 7 of 255. This is screen content, not viewer chrome. It is kept, because the viewer must render a screen as the browser renders the same file.

## View

The view is a pan offset and a zoom factor. It is session state only. It is never stored, and no view change writes a file.

- **Pan:** drag with the primary button anywhere on the canvas, including on a screen body. A press without movement stays an ordinary click on the element under the pointer, so feedback tools receive the internal target. The canvas captures the pointer only after the press moves more than 3px. The wheel pans. Arrow keys pan by 40px when the canvas has focus.
- **Zoom:** zoom out divides by 1.2 and zoom in multiplies by 1.2, about the canvas centre, from 15% to 200%. Ctrl or Cmd with the wheel zooms by 1.05. The toolbar shows the rounded percentage.
- **Fit:** fits every shown screen, with its label and the page label row, into the area right of the panel (from x = min(260, 32% of the width), 50px from the right, 90px from the top, 90px above the bottom). Fit never zooms beyond 100%. With the panel closed, the area starts 50px from the left.
- **Focus:** choosing a screen in navigation centres that screen and its label in the same area, at no more than 100%, and outlines it.
- **Pages panel:** opening or closing the panel never changes the view. A later Fit or focus uses the space of the current panel state.
- **Clearing focus:** a press on the canvas or Escape clears the focused screen. The view does not change.

### When the view changes

Only these events change the view:

1. The first Fit, when the viewer opens.
2. A Fit after a page is chosen.
3. A focus after a screen is chosen.
4. The Fit button, pan gestures, and zoom controls.
5. A window resize, which fits again, as in the prototype.

Requests 1–3 wait until every shown screen is mounted and has its final size. A screen reports its size only after it renders, and it withdraws its size when it is hidden. So a screen that changed on disk while hidden is fitted at its new size. Screen loads, size changes, and live updates never change the view by themselves. One exception follows the prototype: when the chosen page folder is removed, the viewer returns to All pages and fits (see [live-updates.md](live-updates.md)).

## Verification

- `tests/canvas.spec.ts` covers Fit, pan by background and by screen body, zoom limits, the zoom centre, the panel toggle, focus geometry, Escape and press clearing, wheel and keyboard pan, internal hit testing after gestures, and unchanged design-folder bytes.
- `tests/visualMatch.spec.ts` opens the frozen prototype (from a file URL) and the viewer on the HTML-only comparison fixture ([tests/fixtures/comparison](../tests/fixtures/comparison/README.md)). Viewport 1358 × 1318 (the size of `overview.png`), device pixel ratio 2, the same system fonts, and the same panel state. In each state, the same action runs in both pages. The test then checks:
  - Text, on-screen box, and 35 computed style properties of every chrome element must be equal: panel, rows, icons, counts, toolbar, labels, frames, and frame bodies.
  - Whole-window screenshots must match: at most 20 pixels with a channel difference above 16. All measured states had 0 such pixels; the largest difference was 10.
  - States: first Fit, a page chosen, a screen on another page focused, panel closed, Fit with the panel closed, zoomed and panned, a hovered row, a hovered toolbar button, and the empty-page message.
  - The prototype checksums (`REFERENCE.json`) are checked before and after.
- The reference is not versioned with the product. When it is missing, `visualMatch.spec.ts` is skipped. Point `ACCESS_DESIGN_REFERENCE_DIR` at it to run the comparison from another checkout.
