# Acceptance record

Status: access-design 0.0.0, recorded 2026-11-27 (ticket 08). This record maps each acceptance check of the specification to the tests and evidence that cover it. It also lists the limits and the items that are not verified.

Status values:

- **Verified**: an automated test or recorded evidence shows the result.
- **Verified with limits**: the result holds under the stated conditions. The limits are listed.
- **Unverified**: no test or evidence shows the result.

## Test environment

- macOS (Darwin 25.3.0), Apple M4 Pro, 24 GB memory.
- Node.js 22.22.0 for the full suite. The packed-install test also ran the installed CLI with Node.js 24.5.0.
- Playwright Chromium 159.0.8154.6 (headless). No other browser and no other operating system was tested.
- npm 10.9.4.

## Commands

| Command | What it runs |
| --- | --- |
| `npm run typecheck` | The TypeScript checks of the viewer, the Node.js code, and the tests. |
| `npm test` | Builds, then runs the Playwright suite in `tests/` against the built CLI and viewer. Set `ACCESS_DESIGN_REFERENCE_DIR` to the approved prototype folder, or the visual comparison is skipped. |
| `npm run test:package` | Runs `npm pack`, installs the package file into a new project in the system temporary folder, and tests only the installed package (`tests/package/installedPackage.spec.ts`). It needs the npm registry or the npm cache for `parse5` and `css-tree`. Set `ACCESS_DESIGN_TEST_NODE` to run the installed CLI with another Node.js executable. |

## Acceptance checks

Test names are given as `file: test`. All test files are in `tests/` of the source repository.

| Area | Status | Coverage |
| --- | --- | --- |
| Open and discover | Verified | `browsePages.spec.ts`: discovers every HTML screen and lists folders as pages in path order. `liveUpdates.spec.ts`: shows added, moved, and removed screens and folders without a reload. `renderScreen.spec.ts`: ignores workspace files when naming and sizing screens. The packed-install test opens an existing folder with the installed bin. |
| Pages | Verified | `browsePages.spec.ts`: nested pages, an empty page, a `library` page, and root-level screens as Uncategorized (4 tests). `validate.spec.ts`: accepts an empty screens folder and empty page folders. |
| Names and dimensions | Verified | `screenSizes.spec.ts` (14 tests): title, then filename; metadata, then CSS, then 1920 × 1080; a mixed case that resolves each axis separately; invalid and duplicate metadata. No workspace file is read. Contract: [screen-sizing.md](screen-sizing.md). |
| Authored sizes and zoom | Verified with limits | `screenSizes.spec.ts`: resolves the same sizes regardless of zoom. `canvas.spec.ts`: zooms out and in without resizing screens. Limit: `vw`, `vh`, and viewport media queries use the viewer window. |
| Document behaviour | Verified with limits | `renderScreen.spec.ts`: renders like the same file opened directly (boxes and computed styles, including `rem` and `em`); linked CSS, `@import`, images, and a local font. `documentBehavior.spec.ts`: rules and element IDs stay in their own screen; `srcset` and `<picture>` references resolve relative to the screen; each screen's `@keyframes` animation runs. Limits in [rendering.md](rendering.md): `rem` uses the viewer root (16px); `@font-face`, `@keyframes`, layer names, and element IDs are document-wide, so equal names in two screens can conflict; scripts never run; quirks-mode sources differ. |
| Resource loading | Verified | `renderScreen.spec.ts`: relative CSS, image, and font references. `liveUpdates.spec.ts`: shows created and edited images and fonts; moved screens; folder moves above referenced files. `validate.spec.ts`: missing, outside, and case-mismatched references. |
| Isolation | Verified with limits | `renderScreen.spec.ts`: keeps screen styles out of the viewer interface. `documentBehavior.spec.ts`: keeps each screen's rules and element IDs to that screen. Limits: the document-wide names above. |
| Internal targeting | Verified with limits | `renderScreen.spec.ts`: browser hit testing reaches internal headings and buttons. `canvas.spec.ts`: internal elements stay targetable after pan, zoom, and focus. The packed-install test repeats a heading hit test in the installed viewer. In the T3 Code preview, `elementFromPoint` returned the internal elements (ticket 01, manual). **Unverified: the real T3 Code feedback annotation flow** (a person picks an internal element and attaches it to a chat). Agent tools cannot drive that picker. |
| Pan and inert previews | Verified | `canvas.spec.ts`: pans by dragging the background or a screen body; screens never move. `renderScreen.spec.ts`: keeps authored interactions inert (links, forms, checkbox, inline handler, typing). |
| Automatic layout | Verified with limits | `browsePages.spec.ts`: groups by folder and places in one row from path order and frame bounds. `visualMatch.spec.ts`: places the fixture at the prototype's spacing. `liveUpdates.spec.ts`: moves neighbouring screens when a size changes. Limit: one row for all screens (see Scale). |
| Source ownership | Verified | Byte-for-byte folder snapshots before and after: `renderScreen.spec.ts` (viewing, clicking, reloading), `canvas.spec.ts` (pan, zoom, Fit, focus), `liveUpdates.spec.ts` (never changes the design folder while it follows changes), `validate.spec.ts` (every test), `agentSkill.spec.ts`, and the packed-install test. The installed local process answers POST, PUT, PATCH, and DELETE with 405. The packed-install test also checks that the installed Node.js code imports only reading functions from `node:fs` and opens files with `"r"`. |
| Visual match | Verified with limits | `visualMatch.spec.ts` (5 tests) against the frozen prototype: equal text, boxes, and 35 computed style properties of the chrome, and whole-window pixel comparisons in 9 states. Ticket 04 kept reference, viewer, and diff images. Limits: Chromium on macOS only; the reference is not versioned with the product and must be given with `ACCESS_DESIGN_REFERENCE_DIR`. Known differences are listed in [canvas.md](canvas.md). |
| Panel | Verified | `canvas.spec.ts`: opening and closing the Pages panel leaves pan and zoom exactly unchanged. |
| Navigation and zoom | Verified with limits | `browsePages.spec.ts`: filters a page with its descendants; focuses a screen from navigation. `canvas.spec.ts`: zoom buttons, Fit, focus, wheel, and keyboard. Limit: Fit on hundreds of screens gives a zoom near 0%. |
| Live updates | Verified with limits | `liveUpdates.spec.ts` (11 tests): source, CSS, font, image, and folder changes without a reload; the view stays. Limit: tested on macOS only. Recursive folder watching on Linux and Windows is not tested. |
| Partial writes | Verified with limits | `liveUpdates.spec.ts`: keeps the last valid version while a source is empty or unreadable, a stylesheet is unreadable, or a folder is unreadable, then recovers. `screenSizes.spec.ts`: invalid metadata keeps the last valid view. Limit: truncated HTML or CSS that still parses, and partly written images or fonts, are not detected ([live-updates.md](live-updates.md)). |
| Validation success | Verified | `validate.spec.ts`: accepts a valid folder without a workspace file, with partial metadata and unresolvable CSS; passes with warnings only. The packed-install test runs `npx --no access-design validate .design` on the shipped example: 0 errors, 0 warnings, bytes unchanged. |
| Validation errors | Verified with limits | `validate.spec.ts` (15 tests): discovery errors, invalid and duplicate metadata, definitely invalid CSS sizes, missing, outside, and case-mismatched references, unreadable files, and usage errors, each with paths and exit codes. Limits: [validation.md](validation.md), "What validation does not check". |
| Local process | Verified with limits | `localProcess.spec.ts`: missing folder; busy port held by another viewer and by an unrelated server on all interfaces, 0.0.0.0, and 127.0.0.1, which keeps serving; SIGINT and SIGTERM with an open viewer exit 0. The packed-install test: busy port held by an unrelated server, shutdown, release of the port, and restart on the same port with the installed bin. Limit: macOS only. |
| Skill | Verified with limits | `agentSkill.spec.ts` (6 tests) keeps the skill in step with the product. The packed-install test runs the skill's install commands from the installed package. Ticket 07 evaluation: Claude Code 2.1.332 created, validated, inspected, and revised screens with the skill. Codex CLI 0.172.0 created, validated, and revised screens. **Unverified: Codex visual inspection.** In the default macOS sandbox, Chromium could not start (`Permission denied (1100)`). See [agent-skill.md](agent-skill.md). |
| Packaging | Verified with limits | `npm run test:package`: packs, installs the file into a new project outside the checkout, and checks the installed viewer, CLI, skill, documentation, and license notices. No installed file names the source checkout. Runtime dependencies are `css-tree` and `parse5` only. Limits: the package is not published on the npm registry (`private: true`); installation is from a package file. Tested with Node.js 22.22.0 and 24.5.0 on macOS. |
| Scale | Verified with limits | `largeFolder.spec.ts` (240 screens in `npm test`; 1000 screens measured in ticket 05). Fixture, environment, mounted and visible counts, and timings are in [live-updates.md](live-updates.md). There is no screen-count cap. The timings are observations, not a supported performance envelope. |

## Known limits

These limits are part of this version. They are not defects that a test hides.

- **Fit in large folders:** placement uses one row. Fit on hundreds of screens gives a zoom near 0%, so screens cannot be read. Choose a page in the Pages panel.
- **Shared stylesheet edits:** an edit to a file that every screen uses renders every screen again. The cost grows faster than linearly: 1.7 s at 240 screens and 40.1 s at 1000 screens on an Apple M4 Pro (ticket 05 measurement). No performance target is set.
- **Browsers and systems:** only Chromium on macOS is tested. The viewer needs CSS `@scope` and constructable stylesheets. Linux and Windows, including recursive folder watching, are not tested.
- **No direct URL:** the viewer has no URL for one page or screen. Choose it in the Pages panel.
- **Viewport units:** `vw`, `vh`, and viewport media queries use the viewer window, not the screen frame.
- **Document-wide names:** `@font-face`, `@keyframes`, cascade layer names, and element IDs can conflict between screens.
- **Undetected partial writes:** truncated HTML or CSS that still parses renders as it is until the next save.
- **Distribution:** the package is not on the npm registry. Install it from a package file.
- **IPv6-only programs:** a program that listens only on `::1` does not make the port busy. The viewer then serves 127.0.0.1 beside it and takes none of its connections, but a browser that opens `localhost:<port>` can reach that program. Open the printed `http://127.0.0.1:<port>/` URL.

## Unverified items

- The real T3 Code feedback annotation flow. Only browser hit testing and the T3 Code preview's `elementFromPoint` are verified.
- Codex visual inspection of screens inside its macOS sandbox.
- Browsers other than Chromium, and operating systems other than macOS.

## Read-only guarantee

The package contains no prototype-only write behaviour. There is no layout save, screen drag, or comment storage. The local process serves GET and HEAD only. The Node.js code imports only reading functions from `node:fs`. Every test that views, validates, or follows a folder compares its bytes before and after.
