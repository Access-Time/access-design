---
name: access-design
description: Use when creating, editing, or reviewing HTML/CSS design screens in an Access Design `.design/` folder, applying design feedback, exporting selected screens as standalone HTML for Notion or offline review, sharing them at a temporary public link, or fixing `access-design validate` errors. Not for developing Access Design Studio itself.
---

# Access Design

A design folder (usually `.design/`) holds screens as ordinary HTML and CSS files. The `access-design` command validates the folder and serves Studio, a read-only browser app that shows the screens on a canvas. It can also write Studio into a static entry document for static hosting. You change designs only by editing files. Studio from `run` follows each saved file.

This skill ships in the `@accesstime/access-design` package. It follows screen sizing contract version 1 and validation contract version 2.

## Commands

Run the package that is installed in the project. `npx --no` never downloads a different version from the npm registry.

```sh
npx --no access-design validate .design       # check the folder: exit 0 = no errors, 1 = errors, 2 = wrong command or path
npx --no access-design run .design            # serve Studio with live updates at http://127.0.0.1:4317/
npx --no access-design run .design --port 0   # serve Studio on any free port
npx --no access-design build .design          # write .design/index.html for static hosting, then exit
```

- `validate` and `run` only read the folder. They never create or change files.
- `access-design .design` without `run` also serves Studio.
- `run` serves Studio at `/` from the current folder, not from `.design/index.html`. Other design files load from their paths below the root URL, for example `/screens/sign-in/mobile.html`.
- Run `build` only when the user asks for a static or shared canvas. It writes only `.design/index.html`. It exits with 1 and changes nothing when an `index.html` exists that an earlier build did not write. Do not delete or rename that file without the user's approval.
- Studio in the static entry document shows the screen list and the Pages panel names from the last build. Build again after you add, move, remove, or rename a screen. Serve the whole `.design/` folder over HTTP to view it.
- If npx reports that the package is missing, follow [Install or update](#install-or-update).
- Studio runs until it gets Ctrl+C or SIGTERM. Start it as a background process. Read the URL from its line `Open http://127.0.0.1:<port>/`.
- Without `--port`, a busy port 4317 moves to the next free port. A busy port given with `--port` stops the command with a `--port` hint; then use `--port 0`. Always read the URL from the `Open` line. Do not assume port 4317.
- Stop each Studio process that you started before you finish.

## Export or share selected screens

Use `export` when the user wants selected screens as a standalone HTML file or in a Notion HTML block.

```sh
npx --no access-design export "Sign in · Mobile" screens/sign-in/desktop.html --output sign-in.html
```

1. Select one or more screens by exact title or by path relative to the design folder. Quote titles with spaces. If a title is ambiguous, use a path listed in the error. Use `--design-folder <path>` when the folder is outside the default `.design/` location.
2. Choose a new `.html` path in an existing folder. The export includes the selected screens, their local stylesheets, fonts, and images, and the interactive Studio canvas. Open the file directly to check it offline. If an asset is remote, copy it into the design folder and update the reference. For an SVG sprite referenced by `<use>`, inline the symbol in the screen and reference it with `#fragment`.
3. Give the user the generated path. To add it to Notion, upload the file to a `/html` block and select **Interact** if shown. Use the **Pages** panel to choose a page and **Fit** to return to the fitted view.

To give the user a temporary public link instead of a file, run `npx --no access-design share` with the same selectors and `--design-folder` option. It writes no file. It prints the link alone on its own line; give that link to the user. Tell the user that anyone with the link can open it, that it stops working after the time that the command prints, and that they must not share confidential work. A share is a snapshot: after changes, run the command again. Use `share` only when the user asks for a link.

## Folder format

```text
.design/
  screens/                    required; each *.html file below it is a screen
    sign-in/                  page "Sign in"
      desktop.html
      mobile.html
      reset-password/         nested page "Sign in / Reset password"
        mobile.html
    library/                  an ordinary page for reference components
      components.html
    overview.html             root-level screen, listed as "Uncategorized"
  shared/                     CSS, fonts, and images (not screens)
    theme.css
    fonts/pacifico-latin-400-normal.woff2
    images/logo.svg
```

- Each folder below `screens/` is a page. Empty folders are pages too. To group or regroup screens, create, move, or rename files and folders. There is no registry, coordinate file, or comment file. Do not create one.
- After you move a screen to a folder of another depth, correct its relative references. Remove a folder that the move left empty, unless the user wants that page.
- The page name comes from the folder name. `booking-flow` becomes "Booking flow".
- The screen name is the `<title>` text. Without a title, the filename is used: `choose-a_space.html` becomes "Choose a space".
- Studio sorts screens by path. It compares text, not numbers. Use `01-`, `02-` prefixes when order matters. Each page arranges its screens in rows and columns; see [Arrangement](#arrangement).

`example/.design/` beside this file is a complete small folder. It has separate mobile and desktop screens, a nested page, a library page, and a shared stylesheet, font, and image.

## Screens

`example/.design/screens/sign-in/mobile.html`:

```html
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <title>Sign in · Mobile</title>
  <meta name="access-design-width" content="390">
  <meta name="access-design-height" content="844">
  <!-- Row 1 puts this screen below desktop.html, which stays in the default row 0. -->
  <meta name="access-design-row" content="1">
  <link rel="stylesheet" href="../../shared/theme.css">
  <style>
    .mobile { display: grid; gap: 28px; padding: 56px 24px; }
    .mobile .display { font-size: 40px; }
    .mobile form { display: grid; gap: 16px; }
  </style>
</head>
<body>
  <main class="mobile">
    <img src="../../shared/images/logo.svg" width="48" height="48" alt="Checkpoint">
    <h1 class="display">Welcome back</h1>
    <form>
      <label class="field">Email <input type="email" placeholder="you@example.com"></label>
      <label class="field">Password <input type="password"></label>
      <button class="button" type="submit">Sign in</button>
    </form>
    <a class="link" href="reset-password/mobile.html" data-access-design-link="reset-password/mobile.html">Forgot your password?</a>
  </main>
</body>
</html>
```

- Start each screen with `<!doctype html>`.
- Make one screen file for each size. Put mobile and desktop versions in the same page folder, and say the size in the title.
- Only `<body>` content renders. From `<head>`, Studio reads the title, the size and arrangement metadata, stylesheet links, and `<style>`.
- Scripts never run, and clicks, links, and forms do nothing. Only a [screen link](#screen-links) leads to another screen. Show each state (error, empty, open menu) as its own screen with static HTML.

### Size

```html
<meta name="access-design-width" content="390">
<meta name="access-design-height" content="844">
```

- The value is a positive number of CSS pixels without a unit: `390`, `843.5`. `390px`, `0`, `-390`, and `1e3` are errors.
- Use one tag for each axis. Two tags for the same axis is an error, even with the same value.
- Studio resolves each axis separately: metadata, then a definite CSS `width` or `height` on `html`, then on `body`, then the default 1920 × 1080. Content size never sets the frame size.
- The frame clips content at its edges. It does not scroll or stretch content. For a long page, set the height to the full content height, such as `2400`.
- The frame is not a browser viewport. `vw`, `vh`, viewport media queries, and container queries without a container resolve against the Studio window. Do not use them to fit the screen. Use pixel sizes, and make full-height layouts as tall as the screen (`height: 900px`).
- `rem` uses the Studio root size of 16px. `html { font-size: ... }` does not change it.
- Set `body { margin: 0; }`, or the default 8px margin moves the content.

Recommended sizes (any positive size is valid):

| Target | Width × height |
| --- | --- |
| Phone | 390 × 844 (small: 360 × 800) |
| Tablet, portrait | 834 × 1194 (or 768 × 1024) |
| Laptop | 1280 × 800 or 1440 × 900 |
| Desktop | 1920 × 1080 (the default) |

### Arrangement

Studio arranges the screens of each page in a grid of rows and columns. Lower rows appear above. Lower columns appear to the left. Both tags are optional:

`example/.design/screens/sign-in/mobile.html`:

```html
  <!-- Row 1 puts this screen below desktop.html, which stays in the default row 0. -->
  <meta name="access-design-row" content="1">
```

```html
<meta name="access-design-column" content="-1">
```

- The value is a signed whole number: `0`, `2`, `-1`. Leading zeros are accepted (`01` is 1). `+1`, `1.5`, `1px`, `1e2`, and empty or missing content are errors.
- Use one tag for each axis. Two tags for the same axis is an error, even with the same value.
- An omitted row is row 0. A column-only screen reserves that column in row 0.
- An omitted column is automatic. Studio reserves every explicit cell of the page first. Then each row gives its remaining screens the lowest free columns from 0 upward, in path order.
- Use a negative row to add a screen above row 0, and a negative column to add one left of column 0. The other screens keep their indices.
- Indices only set the order. Unused indices take no space: rows 0 and 5 sit as close as rows 0 and 1 when no row lies between them.
- Each column is as wide as its widest screen. Each row is as tall as its tallest screen and its label. Screens sit at the top-left of their cells, 90 px apart. The Studio window width never changes the arrangement.
- Each page has its own grid. A nested page keeps a separate grid beside its parent page's grid. The same cell in two pages is valid.
- A page without arrangement metadata stays one row in path order.
- Two screens of one page with the same row and column is an error (`conflicting-arrangement-cell`).
- A screen with any arrangement error ignores both its row and its column. Studio shows it in row 0 at an automatic column. In a conflict, every involved screen falls back; none keeps the cell.

### Screen links

A screen link is an element that leads to another screen. Mark it with a `data-access-design-link` attribute. In Studio, a reviewer clicks the screen link, or presses Enter on it, to focus the target screen. Use screen links to show a flow, such as sign-in to password reset.

`example/.design/screens/sign-in/mobile.html`:

```html
    <a class="link" href="reset-password/mobile.html" data-access-design-link="reset-password/mobile.html">Forgot your password?</a>
```

- Put the attribute on any element in `<body>`: a link, a button, a card, or a list row.
- Write the value as a path to a screen file, relative to the screen that contains the attribute, as for other local references: `reset-password/mobile.html`, `../checkout/mobile.html`.
- A `?query` and a `#fragment` are ignored. `next.html#top` leads to `next.html`.
- Percent-escapes are decoded. `choose%20a%20space.html` leads to `choose a space.html`.
- An encoded `/` (`%2F`) stays part of one name and does not separate folders. `mobile%2Fstart.html` leads to no screen. Write `mobile/start.html`.
- A plain `<a href>` stays inert. Studio and `validate` ignore `href`. Add the attribute only where the element is a flow step. You can keep `href` beside the attribute.
- Each screen link has one target. To show a branching flow, mark two elements with two different targets.
- A screen link to its own screen is valid. It focuses the same screen again.
- A screen link to a screen on another page is valid. Studio shows that page first.

A screen link is unavailable when its value is one of these:

| Reason | Example value |
| --- | --- |
| Empty, or only spaces | `""` |
| External: a URL scheme, a value that starts with `//`, or an absolute path | `https://example.com/`, `mailto:a@example.com`, `//cdn.example.com/a.html`, `/screens/a.html` |
| Not a screen: the path leaves `screens/`, or the file is not HTML | `../../shared/theme.css` |
| Missing: no screen has the resolved path | `reset-pasword/mobile.html` |

- `validate` reports each unavailable screen link as an `invalid-screen-link` error, with the line and column of the attribute.
- In Studio, an unavailable screen link has an "unavailable" style. Following it keeps the current view and shows "The linked screen is not available."
- `export` does not report screen links to screens that it leaves out. In the exported file, those screen links are unavailable. Screen links between exported screens work.

## Shared styles, fonts, and images

- Keep every local file inside the design folder. Copy brand files in. References that start with `/`, go above the design folder, or reach a symlink that leaves it are errors.
- Write references relative to the file that contains them. A `url()` in a stylesheet is relative to that stylesheet. A screen one folder deeper needs one more `../`.
- Match the letter case of each file name exactly. A case mismatch works on macOS but fails on Linux.
- Write a plain `/` between folders. An encoded `/` (`%2F`) stays part of one name, so the reference names no file, and `validate` reports it as missing.
- Declare each font once, with `@font-face` in a shared stylesheet:

`example/.design/shared/theme.css`:

```css
@font-face {
  font-family: "Pacifico";
  src: url("fonts/pacifico-latin-400-normal.woff2") format("woff2");
  font-display: block;
}
```

- All screens share one document in Studio. `@font-face` family names, `@keyframes` names, and element IDs must mean the same thing in every screen.
- A nested page screen uses the same files with a longer path:

`example/.design/screens/sign-in/reset-password/mobile.html`:

```html
  <link rel="stylesheet" href="../../../shared/theme.css">
```

- Reuse the existing stylesheets, tokens, assets, and library screens before you add new ones. Put a style in a shared stylesheet only when every screen that uses the stylesheet needs it. Otherwise use the screen's own `<style>`.

## Workflow

1. Find the design folder. Read its screens, shared CSS, fonts, images, and library page, and follow their conventions.
2. Edit the HTML and CSS files. Write each file completely in one save. Writing to a temporary file and renaming it is best. Keep unrelated screens, source comments, and resources.
3. Validate the folder. Correct each `error` line, then validate again until the exit code is 0.
4. Inspect the changed screens in Studio.
5. Report the changed files, the validation result, and what you saw in Studio. Give a [link](#links) to each changed screen.

## Validation output

Each problem is one line: `<path>[:<line>:<column>]: <severity> <code>: <message>`. The path is relative to the design folder, so `screens/a.html` is `.design/screens/a.html`.

| Code | Correction |
| --- | --- |
| `invalid-dimension-metadata` | Write a plain number: `content="390"`. |
| `duplicate-dimension-metadata` | Keep one tag for that axis. |
| `invalid-arrangement-metadata` | Write a signed whole number: `content="0"` or `content="-1"`. |
| `duplicate-arrangement-metadata` | Keep one row tag and one column tag. |
| `conflicting-arrangement-cell` | Give each screen of the page its own row and column. The error is reported at every involved screen. |
| `invalid-css-size` | Write a valid length on the root: `390px`, not `390` or `390 px`. |
| `invalid-screen-link` | Correct the `data-access-design-link` path so that it leads to an existing screen, relative to this screen. The message gives the reason: empty, external, not a screen, or missing. |
| `missing-resource` | Correct the relative path, or add the file. |
| `resource-case-mismatch` | Match the letter case of the file name. |
| `reference-outside-design-folder` | After a move, correct the number of `../`. For a file outside the design folder, copy it in and use a relative path. |
| `missing-screens-folder` | Create `screens/` in the design folder. |
| `screens-folder-outside-design-folder` | `screens` is a link that resolves outside the design folder. Move the screens into the design folder, or link to a folder inside it. |
| `unreadable-path` | Correct the file permissions. |
| `viewport-relative-css-size` (warning) | Replace `vw`/`vh` root sizes with pixels or metadata. Check the screen in Studio. |
| `quirks-mode` (warning) | Add `<!doctype html>`. |

Validation does not check layout, overflow, typography, font or image content, remote URLs, or name collisions between screens. Exit code 0 does not mean the design looks right.

## Inspect in Studio

Use the browser tool that your environment has, such as Playwright or a built-in browser preview. If no browser can start, for example in a sandbox, say that you did not inspect the screens, and give the URL to the user. Validation alone cannot find clipped or overlapping content.

1. Open the Studio URL. The Pages panel lists each page with its screen count, and the screen rows. Studio opens on the first page; click a page row to show another page. If a page row shows no screen rows or nested pages below it, its list is collapsed; click the page row, or the arrow at the left of the row ("Screens in <page>"), to expand it. "Expand all pages" in the panel header expands every list. To find a page or screen by name, type in the "Search pages and screens" field of the panel.
2. Click a screen row to focus that screen. The row tooltip is the file path. Focus centres the screen at up to 100%; the toolbar shows the zoom. For 100%, use a window larger than the screen, for example 1800 × 1200 for a 1440 × 900 screen.
3. Check the label above the frame. It shows the screen name and the resolved size, such as `390 × 844`.
4. Check the font (not a fallback font), clipped or overflowing content at the bottom and right edges, images, and the requested change.
5. A "Screen diagnostics" list under the label shows metadata errors. "Showing the last valid version of this screen." means that Studio rejected the latest save.

For scripted checks, each screen is a `figure` whose accessible name is the screen name. The rendered screen root is `[data-ad-screen="screens/sign-in/mobile.html"]`. Take screenshots of that element at 100%.

- Saved changes appear in about a second. Do not reload the page. A new empty file shows "... is empty. It may still be being written." until it has content.
- In the rendered DOM, `html` and `body` are `ad-html` and `ad-body`, and resource URLs look like `/shared/images/logo.svg?ad-v=0`. Write the original relative paths in the source files.
- In a large folder, choose one page in the Pages panel. Fit on hundreds of screens makes them too small to read.

## Links

A Studio URL can name a page and a focused screen in its hash. Give the user such a link to each screen that you created or changed.

```text
<Studio URL>#page=<page path>&screen=<screen path>
```

- The page path is the folder path below `screens/`, without `screens/`: `sign-in` or `sign-in/reset-password`. The page of root-level screens has an empty path: `#page=`.
- The screen path is the file path from the design folder, with `screens/`: `screens/sign-in/mobile.html`.
- Both parts are optional. `screen` without `page`, or with a page that does not hold the screen, shows the screen on its own page.
- Encode each value with `encodeURIComponent`, then put back each `/` (`%2F`). A space is `%20`, and `&` is `%26`.
- For `run`, the Studio URL is the URL from the `Open` line, for example `http://127.0.0.1:4317/`. For a static build, it is the URL of the served design folder, for example `https://example.com/design/`.
- If the screen does not exist, Studio shows the named page. If the page does not exist either, Studio shows the first page.
- After you click a page or screen row, the browser URL shows the hash for that view.

A link to `screens/sign-in/reset-password/mobile.html` in `example/.design/`, from `run` on port 4317:

```text
http://127.0.0.1:4317/#page=sign-in/reset-password&screen=screens/sign-in/reset-password/mobile.html
```

## Apply feedback

1. Find the source file. Feedback names a screen, or points at an element in Studio. The nearest `data-ad-screen` attribute gives the file path. Find the element by its text and classes.
2. Edit the HTML or CSS source. Change only what the feedback asks for.
3. Do not add markers, metadata, or files to record the feedback. Studio has no comment workflow.
4. Validate and inspect again.

## Install or update

1. In the project, run `npm install --save-dev @accesstime/access-design`. With pnpm, run `pnpm add -D @accesstime/access-design`.
2. Add this skill from the installed package: `npx --yes skills add ./node_modules/@accesstime/access-design --agent claude-code codex --yes`. This puts the skill in `.agents/skills/access-design` for Codex and links `.claude/skills/access-design` to it for Claude Code.
3. To update, run `npm install --save-dev @accesstime/access-design@latest`, then run the `skills add` command again. Claude Code and Codex detect changed skill files. If the skill does not change, start a new session.
