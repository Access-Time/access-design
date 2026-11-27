# Live updates

Status: implemented and tested in ticket 05. Rendering is in [rendering.md](rendering.md). Sizing is in [screen-sizing.md](screen-sizing.md). Discovery and placement are in [pages-and-placement.md](pages-and-placement.md). The view is in [canvas.md](canvas.md).

The viewer follows the design folder while it is open. Authors and agents edit files with ordinary tools. The viewer never writes to the folder.

## What the viewer follows

| Change | Result |
| --- | --- |
| An HTML screen is created, moved, renamed, or removed | Navigation and the canvas show the new folder state. |
| A page folder is created, moved, renamed, or removed | Navigation and grouping follow the folder. Empty folders stay listed. |
| A screen source is edited (content, `<title>`, metadata) | That screen renders again with its new name and size. |
| A stylesheet or `@import` sheet is edited, created, or removed | Every screen that references it renders again. |
| An image or font file is edited, created, or removed | Every screen that references it renders again and loads the new file. |
| A folder above a referenced file is moved or removed | Every screen that references a file inside it renders again. |
| A file that no screen references changes | Nothing renders again. |

When a screen changes size, the screens after it move (see [pages-and-placement.md](pages-and-placement.md)). The view does not move.

## How it works

1. The local process watches the design folder with recursive `fs.watch` (`src/workspace/watchDesignFolder.ts`). The watcher is not persistent and closes on shutdown.
2. Events are grouped: a burst ends after 50 ms without events. Each burst gives one revision with the list of changed paths. A path can name a file or a folder, and the item can be gone.
3. `GET /api/events` is a server-sent event stream. The first message of each connection has the current revision without paths. Each later message is `{"revision": n, "paths": [...]}`. `paths` is `null` when the platform does not name the changed file.
4. The viewer opens the stream before it reads anything. It reads the folder snapshot only after the first message, so a change between the first read and the opening of the stream is not lost.
5. If a message skips a revision, or a reconnect reports another revision, the viewer treats the change as unknown and reads everything again.
6. The viewer reads the snapshot again after each change below `screens/`. An unchanged snapshot keeps its identity, so nothing renders again.
7. Each screen records the design-folder files it depends on: its HTML source, and every stylesheet, `@import`, image, font, and other resource that it references, including files that do not exist yet. A screen loads again only when a change touches one of these paths or a folder above them. Paths are compared without letter case and Unicode normalization differences, so an extra match causes only an extra load.
8. One load per screen runs at a time. Changes that arrive during a load are checked when it ends, so they are not lost.
9. Resource URLs carry a per-file version (`?ad-v=<n>`). The version changes when a change touches the file or a folder above it. Screens that share an unchanged image or font share one URL. A changed file gets a new URL, so the browser cannot show an earlier copy. The local process ignores the query.
10. The new version of a screen replaces the old one in one layout step before paint. Other screens keep their DOM: they are not mounted again.

## View rules

- Live updates never change pan or zoom.
- A surviving focused screen stays focused, also when other screens move.
- A removed focused screen loses focus. The view does not move. A screen that later appears at the same path is not focused.
- A removed chosen page returns the viewer to All pages and fits the screens, as in the prototype. A chosen page whose folder still exists stays chosen, also when it is empty.
- The root page (Uncategorized) exists while it has screens.
- Placement is derived. Screens after an added, removed, or resized screen move under a fixed view. The view is not anchored to the focused screen. That would be a new rule.
- A first Fit that waits for screens (an empty folder) applies when the first screen appears.

## Partial-write policy

The viewer keeps the last valid version in these detectable states, and recovers when a valid file returns:

| State | Detection | Result |
| --- | --- | --- |
| A save in several steps (truncate, write, rename) | Events within 50 ms form one burst | The viewer reads once, after the burst. |
| The screen source is empty or only whitespace | Text check | Keeps the shown version. Shows "`<path>` is empty. It may still be being written." and "Showing the last valid version of this screen." |
| The screen source cannot be read (permissions, a read error, a response shorter than announced) | Error status or failed response | Keeps the shown version. Shows "Could not load `<path>`." and the last-valid message. |
| A linked or imported stylesheet exists but cannot be read | Error status other than 404, or failed response | Keeps the shown version. Shows "Could not load `<path>`." and the last-valid message. |
| Invalid or duplicate dimension metadata | Metadata rules ([screen-sizing.md](screen-sizing.md)) | Keeps a shown version without diagnostics. Shows the diagnostics and the last-valid message. |
| The folder snapshot cannot be read | Error status | Keeps the shown pages and screens. The next change reads again. |

On first load there is no earlier version, so the screen shows the error or diagnostics.

These states are not detected, and the viewer shows them as they are:

- A truncated HTML document that still parses. HTML parsing never fails, so the viewer cannot know that text is missing. The next save replaces it.
- Truncated CSS. CSS parsing skips what it cannot read.
- A stylesheet that does not exist (404). This is a valid state, for example after the author removes a stylesheet. The screen renders without it, as a browser would.
- An image or font that is missing or partly written when the browser loads it. The browser shows a broken image or the fallback font until the next change to that file.
- A burst with pauses longer than 50 ms. Each part is read as it arrives.

## Process

- The watcher starts after the port is bound, so a busy port leaves no watcher.
- `SIGINT` and `SIGTERM` close the watcher, end every event stream, close all connections, and exit with code 0. Tests cover both signals with an open viewer.
- Served files are opened before the response headers, so an unreadable file gives an error status, not a broken `200` response.

## Larger folders

`tests/largeFolder.spec.ts` builds a generated folder (`tests/support/largeFolder.ts`) and records what happens. It checks behaviour only. There is no screen-count cap. **No latency threshold has been agreed. The timings below are observations, not requirements.**

### Fixture

- Page folders with 15 screens each. Every fourth page is nested in the one before.
- Screen sizes cycle through mobile metadata (390 × 844), tablet metadata (834 × 1194), desktop metadata (1440 × 900), a CSS body size (1280 × 800), and the fallback (1920 × 1080).
- Each screen links `shared/base.css`, which imports `shared/tokens.css` with a local WOFF2 font (Pacifico, 32 KB). Each screen shows 4 of 8 shared SVG images. Each screen has 104 elements.
- Set `ACCESS_DESIGN_LARGE_SCREENS` to change the screen count (default 240).

### Environment

macOS (Darwin 25.3.0), Apple M4 Pro with 14 cores, 24 GB memory, Node.js 22.22.0, Playwright Chromium 159.0.8154.6 (headless), viewport 1280 × 720, device pixel ratio 1, one worker (`npx playwright test tests/largeFolder.spec.ts --workers=1`). Timings are wall-clock times in the test process, from the file write to the result in the page. They include Playwright polling (up to about 50 ms).

### Results (measured 2026-11-27)

| Measurement | 240 screens, 16 pages | 1000 screens, 67 pages |
| --- | --- | --- |
| HTML / shared resource bytes | 896 KB / 34 KB | 3.7 MB / 34 KB |
| Open: all screens mounted and first Fit | 2.1 s | 21.2 s |
| Mounted screens / screens inside the canvas at Fit | 240 / 240 | 1000 / 1000 |
| Zoom after Fit | 0% (rounded) | 0% (rounded) |
| DOM elements in the page | 28,984 | 120,643 |
| Font requests / image requests at open | 9 / 8 | 10 / 8 |
| Edit one screen: visible | 0.20 s | 0.77 s |
| Edit one screen: screens rendered again | 1 | 1 |
| Edit the token sheet that every screen imports: all updated | 1.7 s | 40.1 s |
| Edit the shared sheet: screens rendered again | 240 | 1000 |
| Add a screen: visible | 0.20 s | 0.49 s |
| Remove a screen: gone | 0.17 s | 0.93 s |
| View after all edits | unchanged | unchanged |
| Drag pan (40 pointer steps): frames, median / p95 / max interval | 63, 33 / 50 / 83 ms | 83, 33 / 200 / 383 ms |
| Ctrl + wheel zoom (10 steps): median / p95 / max interval | 17 / 17 / 33 ms | 17 / 17 / 17 ms |

### Observations

- Every shown screen is mounted. There is no virtualization, so "visible" is all mounted screens at Fit, but at Fit the screens are too small to read.
- Fit has no lower zoom limit, and placement uses one row (ticket 03). With hundreds of screens, Fit shows the whole row at well under 1%. This is a placement and Fit question, not a live-update one. Page filters give readable groups.
- A change to one file renders only the screens that depend on it. Time grows with folder size because the browser recalculates styles for the whole document.
- A change to a file that every screen uses renders every screen again. This cost grows faster than linearly. Each screen adds and removes its own adopted stylesheet, and each mount reads computed styles for its CSS size and background, which forces a style recalculation of the whole document. In an experiment at 1000 screens without the two computed-style reads, open took 10.2 s and the shared-sheet edit 22.8 s. The size read is required by the sizing rules, so it stays. Batched mounting or not mounting screens outside the view would be the next steps. Neither is specified.
- The font is requested about 10 times at open, not once per screen. Screens that load at the same time can each start a request before the first one finishes. Images are requested once each.
- Gesture timings come from Playwright's synthetic input in headless Chromium, so they show trends only. Drag pans run at about 30 frames per second for 240 screens, with longer pauses for 1000. Wheel zoom stays at the display rate in both.
