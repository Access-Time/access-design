# HTML-only comparison fixture

This folder holds the HTML-only comparison fixture that the specification defines ("HTML-only visual comparison fixture"). It is a derived copy of the Common Ground sample in the frozen prototype reference (`.james/html-design-canvas/docs/design/reference/.design/`). The frozen reference stays unchanged.

## Changes from the original sample

1. Each screen has a `<title>` and the two dimension tags directly after `<meta charset="utf-8">`:

   | Screen path | Title | Width | Height |
   | --- | --- | --- | --- |
   | `screens/booking/choose.html` | Choose a space | 360 | 700 |
   | `screens/booking/reserve.html` | Reserve a desk | 360 | 700 |
   | `screens/confirmation/confirmed.html` | You're booked | 360 | 700 |
   | `screens/library/foundations.html` | Foundations | 860 | 760 |

2. `workspace.json` is not copied. No historical IDs, coordinates, flows, or library registries are in the metadata.

The rest of the HTML and `shared/theme.css` are byte-for-byte copies. The original `fonts/` folder is empty, so it is not present here.

## Use

- `tests/visualMatch.spec.ts` renders this fixture in the viewer and the frozen prototype side by side and compares them.
- `tests/canvas.spec.ts` uses it for pan, zoom, Fit, and focus checks.

Tests copy the fixture into a temporary folder before they start the viewer. Do not edit these files to make a comparison pass.
