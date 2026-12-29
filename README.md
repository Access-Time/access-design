# Access Design

[![npm version](https://img.shields.io/npm/v/@accesstime/access-design)](https://www.npmjs.com/package/@accesstime/access-design) [![npm downloads](https://img.shields.io/npm/dm/@accesstime/access-design)](https://www.npmjs.com/package/@accesstime/access-design) [![CI](https://github.com/Access-Time/access-design/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/Access-Time/access-design/actions/workflows/ci.yml) [![Node.js](https://img.shields.io/node/v/@accesstime/access-design)](https://nodejs.org/)

Access Design lets coding agents make quick UI designs in HTML and CSS, a format they already know well. The designs stay in your project, in a `.design/` folder beside the code that they describe.

Use it to try ideas and iterate on the designs of smaller projects without Figma or another design tool:

1. Ask Claude Code or Codex for a screen. The agent writes ordinary HTML and CSS files.
2. Review all screens together on a local canvas. The canvas updates when a file changes.
3. Give feedback. The agent edits the files, and you see the result at once.

The package contains Studio (the read-only review app), a `validate` command that finds authoring errors, a `build` command that writes Studio into a static entry document for static hosting, and an agent skill that teaches Codex and Claude Code the folder format. Studio and `validate` never change your files. `build` writes only `.design/index.html`.

![Access Design Studio. The Pages panel lists each page folder and its screens. The canvas shows the screen of the first page, Library, at its own size.](media/canvas-all-pages.webp)

*The skill's example folder in Studio. Each folder below `screens/` is a page, and each HTML file is a screen.*

## Requirements

Node.js 22 or later.

## Install and run the release

The [npm package](https://www.npmjs.com/package/@accesstime/access-design) includes the built Studio app and the CLI. You do not need to clone this repository or build the source.

### Install globally

1. Install the latest release:

   ```sh
   npm install --global @accesstime/access-design@latest
   ```

2. From your project's root folder, install the agent skill from GitHub with the [skills](https://github.com/vercel-labs/skills) CLI (Node.js 22.20 or later):

   ```sh
   npx --yes skills add Access-Time/access-design --skill access-design
   ```

   Follow the prompts to choose your coding agents. Add `--global` to make the skill available across projects. This installs the skill from the repository's default branch. Skip this step if you only need Studio and the validator.

3. Ask your agent to create a design. For example:

   > Use the access-design skill to create a sign-in page with mobile and desktop screens.

4. From your project's root folder, start Studio after the agent creates the `.design/` folder:

   ```sh
   access-design run
   ```

   Open the URL printed in the terminal. Studio follows saved changes. Press Ctrl+C to stop it.

5. To check the design folder for authoring errors, run:

   ```sh
   access-design validate
   ```

The commands use `.design/` in the current folder by default. To update the global installation, run the install command again.

### Install in a project

Use a project installation to keep the package version with your project and install the bundled agent skill.

Run these steps from your project's root folder.

1. Install Access Design as a development dependency:

   ```sh
   npm install --save-dev @accesstime/access-design
   ```

   Or, with pnpm:

   ```sh
   pnpm add -D @accesstime/access-design
   ```

2. Add the agent skill for Claude Code and Codex with the [skills](https://github.com/vercel-labs/skills) CLI (Node.js 22.20 or later):

   ```sh
   npx --yes skills add ./node_modules/@accesstime/access-design
   ```

   The skill teaches your agent how to create and edit design screens. Follow the prompts to choose your coding agents. Skip this step if you only need Studio and the validator.

3. Ask your agent to create a design. For example:

   > Use the access-design skill to create a sign-in page with mobile and desktop screens.

4. Start Studio after the agent creates the `.design/` folder:

   ```sh
   npx --no access-design run .design
   ```

   Open the URL printed in the terminal. Keep Studio running as the agent edits the screens. Press Ctrl+C to stop it.

With `--no`, npx runs the version installed in the project and never downloads another one.

### Update a project installation

1. Update the package with your project's package manager:

   ```sh
   npm install --save-dev @accesstime/access-design@latest
   ```

   Or, with pnpm:

   ```sh
   pnpm add -D @accesstime/access-design@latest
   ```

2. If you installed the agent skill, run the `skills add` command from step 2 again to refresh it.

## Commands

Run commands from your project's root folder.

| Command | What it does |
| --- | --- |
| `access-design run` | Serve Studio for `.design/` at `http://127.0.0.1:4317/`, with live updates. If port 4317 is busy, it uses the next free port. It never writes `index.html`. |
| `access-design run path/to/design` | Serve Studio for another design folder. |
| `access-design run --port 4320` | Use a specific port. If it is busy, the command stops with an error. |
| `access-design run --port 0` | Use any free port. Open the URL printed in the terminal. |
| `access-design` | Same as `access-design run`. The folder and `--port` options work the same way. |
| `access-design build` | Write `.design/index.html` for static hosting, then exit. See [Share a static canvas](#share-a-static-canvas). |
| `access-design build path/to/design` | Build another design folder. |
| `access-design export "Sign in · Mobile" -o review.html` | Export selected screens as a standalone HTML canvas. See [Export screens for Notion](#export-screens-for-notion). |
| `access-design share <selectors...> [--design-folder <path>] [--server <url>]` | Share selected screens at a temporary public link. See [Share screens with a link](#share-screens-with-a-link). |
| `access-design validate` | Check `.design/` for authoring errors. |
| `access-design validate path/to/design` | Check another design folder. |
| `access-design --help` | Show commands and options. |
| `access-design validate --help` | Show validation options and exit codes. |

Without `--port`, a busy port 4317 does not stop `run`. It tries each next port up to `65535` and serves on the first free one. It prints which port it uses and the URL to open. A port that you give with `--port` is never changed: if it is busy, the command stops with an error.

A command name counts only as the first argument. To serve a design folder named `run`, `build`, or `validate` without a command, write `access-design -- build`.

## Use Studio

- Studio opens on the first page in the Pages panel. Click a page to show that page and its nested pages. If the shown page is removed, Studio shows the first remaining page.
- Click a screen row to focus that screen. The canvas centres it at up to 100%, and the frame gets a blue outline.
- Each frame label shows the screen name (from `<title>`) and its resolved size.
- Drag the background or a screen to pan. Scroll to pan too. When the canvas has keyboard focus, the arrow keys also pan.
- Use **−** and **+**, or Ctrl/Cmd and scroll, to zoom. On a touch screen, pinch with two fingers to zoom around them. **Fit** shows all visible screens.
- Below 25% zoom, the CSS animations in screens stop on their current frame. They continue when you zoom to 25% or more. Studio does not render screens outside the canvas until you pan them into view. These rules save work in Studio only; they do not change the screen files.
- Press Escape to clear the focused screen. This works wherever keyboard focus is in Studio, including the Pages panel.
- The URL names the shown page and the focused screen, for example `#page=booking&screen=screens/booking/choose.html`. Copy the URL to share that view; the link opens on the same page and screen. Each page or screen choice, and each cleared focus, is a browser history entry, so Back and Forward move between them. A page that Studio changes for you, such as when a live update removes the shown page, replaces the current entry instead. A link that names a page or screen that no longer exists opens on the first page.
- Opening or closing the Pages panel does not move the view.
- Click the arrow at the left of a page row to collapse or expand the screen list of that page: its screen rows and its nested pages. Each page with screens or nested pages has an arrow. A nested page keeps its own choice, and shows it again when its parent expands. Alt-click (Option-click on macOS) the arrow to collapse or expand the page and every page nested in it. The arrow does not change the shown page, the focused screen, or the view. Click the rest of the row to show the page; this also expands its screen list. This browser remembers each collapsed list for each design folder.
- Click **Collapse all pages** in the Pages panel header to collapse every screen list. When all lists are collapsed, the same control is **Expand all pages**.
- Type in the **Search** field of the Pages panel to find pages and screens by name. The panel then lists only the pages whose names contain the text, with all their screens and nested pages, and the screens whose names contain the text, under their page rows. Case does not matter, and collapsed screen lists do not hide results. Click a result to show the page or focus the screen; during a search, showing a page does not expand its screen list. Press Escape in the field to clear it; the panel then shows the tree as before the search, with the same collapsed lists. Press Escape in the empty field to leave it.
- Click a screen link to follow it. A screen link is an element with a `data-access-design-link` attribute, such as `<button data-access-design-link="choose.html">`. Its value is the path to another screen, relative to the screen file. Studio focuses the target screen as a screen row does, and shows the target's page first when it is on another page. Each followed screen link is a browser history entry, so Back and Forward step through the flow. Tab moves keyboard focus through the screen links on the canvas, and Enter follows the focused one. A drag that starts on a screen link pans and does not follow it.
- Click anywhere else on the canvas, in a screen or on the background, to find the screen links. All screen links on the canvas then briefly fade in an outline that pulses once and fades out again. A new click starts the marks again. A drag does not show them. When your system asks for reduced motion, the marks disappear with no fade.
- A screen link whose target is not a screen in the design folder has a dashed orange outline when you point to it. This includes a target removed during a live update; the screen link works again when the target comes back. Following it keeps the view and shows "The linked screen is not available." The message clears at your next page or screen choice.
- Other clicks, links, and forms inside screens do nothing. An ordinary `<a href>` stays inert. A drag never changes a screen.

![A focused mobile screen at 78% zoom, below the edge of the desktop screen. Its row in the Pages panel and its frame are highlighted, and its label shows "Sign in · Mobile" and "390 × 844".](media/canvas-focus.webp)

## Share a static canvas

Use a static build to share the canvas through ordinary static HTTP hosting, for example to link it from a pull request. The build writes a static entry document, and Studio runs from that document with no Access Design process.

1. Build the canvas:

   ```sh
   access-design build .design
   ```

   The command writes the static entry document, `.design/index.html`, and exits. The entry document contains Studio and the list of pages and screens, with each screen's name. It references your screens, stylesheets, fonts, and images. It does not copy or change them.

2. Publish the whole `.design/` folder with your static hosting workflow. Keep its folder structure. The canvas works at the domain root or below a nested path, such as `https://example.com/designs/`. Open the folder URL, with or without a trailing `/`, or open its `index.html`. A host may serve the folder without a trailing `/` and without a redirect; the canvas still loads the screens from that folder. To send someone to a specific page or screen, copy the URL after you choose it.

3. After you change the designs, run the build again and publish the folder again. The hosted screen list and Pages panel names come from the last build. Screens and resources load from their files, so publish a build together with the design files it was built from.

Studio in the static entry document has the same pages, screen navigation, pan, zoom, and Fit as Studio from `access-design run`. It does not follow file changes. Serve the folder over HTTP; opening the entry document directly from the file system is not supported.

While `access-design run` is active, it answers `/` and `/index.html` with an entry document made from the current folder. It does not serve a `.design/index.html` file at those paths, in any letter case, whether a build wrote it or not. It also answers `/api/events` with its live event stream, so it does not serve a `.design/api/events` file at that path.

The build replaces an `index.html` that an earlier build wrote. If `.design/index.html` exists and the build did not write it, the build stops with an error and leaves the file unchanged. Move or rename that file, then build again. The entry document is outside `screens/`, so it is never listed as a screen.

## Export screens for Notion

1. Select one or more screens by their exact names or by their paths relative to the design folder. Quote names with spaces.

   ```sh
   access-design export "Sign in · Mobile" screens/sign-in/desktop.html --output sign-in.html
   ```

   The command reads `.design/` by default. Use `--design-folder <path>` to choose another design folder. If more than one screen has the same name, use the path shown in the error. Choose a new `.html` output path for each export.

2. In your Notion spec, type `/html` to add an HTML block. Upload the generated file to that block. [Notion's HTML block documentation](https://developers.notion.com/reference/block#html-blocks)
3. Select **Interact** if Notion shows it. Choose a page in the **Pages** panel at the top left, or choose **All screens**. Use the canvas controls to zoom or fit the screens. On a phone or tablet, you can also pinch the canvas to zoom. Drag the canvas or use the arrow keys to pan.

You can also open the HTML file directly in a browser. It contains the selected screens, their local stylesheets, fonts, and images, and the canvas controls. The controls work offline. Screen links between exported screens work as they do in Studio, but they make no browser history entries. A screen link to a screen that the export left out is unavailable. Ordinary links, forms, and scripts stay inactive as they do in Studio.

Export stops if a screen loads a missing file, a file outside the design folder, or a remote asset. Copy remote assets into the design folder and update their references before you export. If an SVG `<use>` element references a separate sprite file, inline its symbol in the screen and use a `#fragment` reference.

To share changes, export to a new file and upload it to the block.

## Share screens with a link

Use `share` to get a quick opinion on some screens, for example during a call or a chat.

1. Select screens in the same way as for `export`:

   ```sh
   access-design share "Sign in · Mobile" screens/sign-in/desktop.html
   ```

   The command makes an export in memory and sends it to a share server. It writes no local file. It prints a public link on its own line, and the time when the link stops working.

2. Send the link to your team. Anyone with the link can open it in a browser, with no sign-in. They see the same canvas as in an export: pages, screens, screen links, and canvas controls.

A share is a snapshot. It does not show later changes to the design folder. After you change the designs, run the command again and send the new link.

On the public share server, a share lasts 10 minutes. Then the share server deletes it. The link is public, so do not share confidential work. The command stops before it sends an export larger than 10 MB. To report abuse of a share, [open a GitHub issue](https://github.com/Access-Time/access-design/issues).

### Run your own share server

Run your own share server if you need links that last longer, or if your designs must not go to the public share server. The share server code is in this repository, in `apps/share-server`, under the same MIT licence. It runs on [Convex](https://www.convex.dev/).

1. Install the dependencies. Run this command from the repository root:

   ```sh
   pnpm install
   ```

2. Create a Convex project for the share server. Run this command from `apps/share-server`. If you are not logged in to Convex, it asks you to log in. Then choose your team and a project name at the prompts:

   ```sh
   npx convex dev --once
   ```

3. Deploy the share server to the production deployment of that project. Run this command from `apps/share-server`:

   ```sh
   npx convex deploy
   ```

4. Set the share lifetime in minutes. The default is 10. For example, for 24 hours:

   ```sh
   npx convex env set --prod SHARE_LIFETIME_MINUTES 1440
   ```

5. Point the CLI at your share server. Use the `--server <url>` option for one command, or set the `ACCESS_DESIGN_SHARE_URL` environment variable for every command. If you use both, `--server` wins. The URL is the HTTP actions URL of your production deployment, which ends in `.convex.site`. The Convex dashboard shows it.

## Design folder format

```text
.design/
  screens/                  required; each *.html file below it is a screen
    sign-in/                page "Sign in"
      mobile.html
      desktop.html
      reset-password/       nested page "Sign in / Reset password"
        mobile.html
    library/                an ordinary page
      components.html
    overview.html           root-level screen, listed as "Uncategorized"
  shared/                   stylesheets, fonts, and images
```

- Folders below `screens/` are pages. Empty folders are pages too. There is no registry or coordinate file.
- The `<title>` names the screen. Without a title, the filename is used.
- Optional size metadata, in CSS pixels without a unit:

  ```html
  <meta name="access-design-width" content="390">
  <meta name="access-design-height" content="844">
  ```

- Each axis resolves separately: metadata, then a definite CSS `width` or `height` on `html` or `body`, then 1920 × 1080.
- References to stylesheets, fonts, and images are relative to the file that contains them, and must stay inside the design folder.
- Studio groups screens by page and sorts them by path. Each page arranges its screens in rows and columns; see [Screen arrangement](#screen-arrangement). You cannot drag screens to new positions.

The skill example `skills/access-design/example/.design/` is a complete small folder. Here is its **Sign in** page in Studio. The page includes its nested page **Reset password**, and each screen keeps its own size. The mobile screen declares row 1, so it appears below the desktop screen:

![The Sign in page chosen in the Pages panel. The canvas shows "Sign in · Desktop" at 1440 × 900, with "Sign in · Mobile" at 390 × 844 below it, and "Reset password · Mobile" from the nested page to the right.](media/canvas-page.webp)

### Screen arrangement

Screen arrangement is the organization of a page's screens into rows and columns. Each screen can declare its cell with two optional tags in its `<head>`:

```html
<meta name="access-design-row" content="0">
<meta name="access-design-column" content="1">
```

- Each value is a signed whole number, such as `0`, `3`, or `-1`. Leading zeros are accepted, so `01` is 1. A plus sign (`+1`), fractions (`1.5`), units (`1px`), exponents (`1e2`), and empty or missing `content` are invalid.
- Lower rows appear above. Lower columns appear to the left. Zero is an ordinary index, not a fixed point on the canvas.
- An omitted row is row 0.
- An omitted column is assigned automatically. Studio first reserves every explicit cell of the page. Then each row gives its remaining screens the lowest free columns from 0 upward, in file-path order. A screen with only a column reserves that column in row 0.
- Negative indices add rows above row 0 or columns to the left of column 0, so the other screens keep their indices.
- Unused indices take no space. Rows 0 and 10 sit as close together as rows 0 and 1 when no row lies between them.
- Each column is as wide as its widest screen. Each row is as tall as its tallest screen, including its frame label. Screens align to the top-left corner of their cells, with 90 canvas pixels between occupied rows and columns.
- Each page has its own grid. Equal cells in different pages do not conflict. When Studio shows a page with its nested pages, each page keeps its own grid, and Studio places the page areas side by side without overlap.
- The arrangement does not depend on the browser width. Resizing the window does not move screens.
- A page without arrangement metadata keeps one row in file-path order.

`access-design validate` reports arrangement errors, and each error fails validation:

| Code | Cause |
| --- | --- |
| `invalid-arrangement-metadata` | A value that is not a signed whole number, or a tag without a `content` attribute. |
| `duplicate-arrangement-metadata` | More than one tag for the same axis in one screen, even with the same value. |
| `conflicting-arrangement-cell` | Two or more screens of one page declare the same row and column. Validation reports the error at each of these screens. |

A screen with any of these errors ignores both its row and its column. Studio still shows the screen, in row 0 at an automatic column. In a conflict, every involved screen falls back this way, so no screen keeps the cell.

In the skill example, `screens/sign-in/mobile.html` declares only `access-design-row` with the value `1`. Its column is automatic, so it takes column 0 of row 1. `desktop.html` has no arrangement metadata, so it stays in row 0, column 0, and the mobile screen appears below it. The nested page **Reset password** keeps its own grid to the right.

## Develop from source

See the [contribution guide](https://github.com/Access-Time/access-design/blob/main/CONTRIBUTING.md) for setup, bug reports, tests, and pull requests. Follow the [coding standards](https://github.com/Access-Time/access-design/blob/main/CODING_STANDARDS.md) when changing code.

Development needs pnpm 10 (`packageManager` in `package.json` pins the version). In the source repository:

```sh
pnpm install
pnpm typecheck
pnpm test:unit          # runs workspace Vitest tests without building Studio
pnpm test               # builds, then runs workspace module tests and Playwright tests
pnpm test:package       # packs, installs into a temporary npm project, and tests the installed package
pnpm verify             # runs typecheck, test, and test:package in that order (CI's checks except test:large)
pnpm test:large         # builds, then runs the 240-screen large-folder test alone and logs its timings
pnpm skill:link         # links skills/access-design into .claude/skills/ and .agents/skills/ for this repo
pnpm design             # builds, then serves this repo's own .design/ folder
```

Run `pnpm --filter @access-design/shared test:watch` to watch shared tests. Replace the package name with `@access-design/cli` or `@access-design/studio` to watch that app. Vitest runs TypeScript tests directly; `pnpm typecheck` checks their types separately. Each workspace package declares its own test dependencies. Studio runs some specs in headless Chromium through Vitest browser mode. The `browserSpecs` list in `apps/studio/vitest.config.ts` selects them with paths and globs, such as `src/rendering/**/*.spec.ts`. Install Chromium with `pnpm exec playwright install chromium` first.

### Repository structure

The repository is a pnpm workspace with three private apps and a private shared package. The root package assembles and publishes one `@accesstime/access-design` npm package.

```text
apps/
  cli/
  share-server/
  studio/
packages/
  shared/
skills/
  access-design/
    SKILL.md
    example/
tests/
```

| Location | Responsibilities |
| --- | --- |
| `apps/cli/` | Own the `access-design` command. Read `.design` folders, discover pages and screens, parse HTML metadata, and validate files. Run the local HTTP server and file watcher. Make the entry document from the Studio template and the design folder data, serve it and the design files, and send the live events. Write the static entry document and protect authored files at its path. Handle terminal output and process shutdown. |
| `apps/share-server/` | Own the share server, a Convex project. Store each share, serve it at its link with a strict Content Security Policy, and delete it when its lifetime ends. It is not part of the published npm package. |
| `apps/studio/` | Own the React interface. Render screens and styles, load resources, and resolve dimensions that require browser layout. Handle page navigation, collapsed screen lists, diagnostics display, screen focus, pan, and zoom. Read the entry document once into a design source: the design folder data and its changes, access to the design files, and what the kind of document allows, such as URL history. Build `entry-document.html`, the template of the entry document, with the Studio script and styles inside. |
| `packages/shared/` | Own types and rules that both apps need, such as screen records, change-event definitions, the screen metadata rules, and the resource rules that decide which attributes and links load design files. Both apps declare this package as a dependency. Keep it free of Node.js, DOM, and React dependencies. Add code here only when both apps need it. |
| `skills/access-design/` | Own the installable agent instructions and example design folder. Keep the skill at the repository root and include it in the published npm package. Support installation from GitHub and from the installed package. |
| `tests/` | Check complete application workflows and installation of the published package. Keep unit tests and tests for one module beside the code they test in each app or package. |

The CLI reads the design folder data: the pages, the screens, and the name of each screen. The Pages panel uses those names. The data does not carry sizes or metadata diagnostics. Each screen frame reads its name, explicit dimensions, and metadata diagnostics from the same source that it renders, with the same shared metadata rules, so a frame never shows one version of a file at the size of another. Studio then resolves CSS dimensions in the browser. The shared package contains their common definitions and rules.

Studio always starts from an entry document. The Studio build writes `entry-document.html`, the template: the Studio page with its script and styles inside. The CLI adds a `<meta name="access-design-generated" content="static-canvas">` marker and a JSON element with the design folder data. Studio reads the data from that element. The data names its kind, `live`, `static`, or `export`, and carries only the fields of that kind. The entry document reader checks that each kind has only its own fields. After that, only the design source in Studio decides behavior from the kind. A live or static document loads screens and resources relative to the entry document URL.

- `access-design build` writes the entry document to `.design/index.html`. Its data has the `static` kind and no live revision, so Studio never requests the event stream.
- `access-design run` serves the design folder as plain files at the server root. It answers `/` and `/index.html` with an entry document made in memory, and never writes it to disk. Its data has the `live` kind and includes a live revision: a random instance ID that the process makes when it starts, and a revision number. Because of that revision, Studio opens `/api/events`, the only path that the server adds. Each event carries the new design folder data and the changed paths. Studio takes the data, reloads only the screens that the paths affect, and keeps pan, zoom, and focus. A message from a restarted process, or one that skips revisions, makes Studio reload every screen. If the first read of the design folder fails, the data is empty and carries the read error. Studio shows that error until a read succeeds. The data also has a design folder ID: a truncated SHA-256 hash of the folder's real path, so the path itself does not show.
- `access-design export` writes a self-contained entry document with the `export` kind. Its data lists the selected screens, the pages that hold them, and the text and data URLs of the files that they use. Studio reads screens and resources from those files, shows all screens, and does not change the URL. If a screen uses a file that the export does not contain, the screen frame shows that problem as a diagnostic, and the console shows a warning.

Studio keeps collapsed screen lists in the browser's `localStorage`, one entry for each design folder. Every `run` process serves its folder at the root of the same default origin, so the entry key includes the design folder ID. A built entry document has no ID, so its key uses the folder URL of the entry document. If the storage is blocked or holds invalid data, every list starts expanded and the choices last only for the visit.

The CLI entry point wires the command interface to its handlers. Commander declarations live in `apps/cli/src/commands/createProgram.ts`. The run, build, and validate handlers own application behavior; Commander generates help and reports argument errors.

Each app owns its dependencies, TypeScript configuration, and build. The CLI and Studio declare `@access-design/shared` as a workspace dependency. Run `pnpm build` from the root to build the workspace and assemble the release in `dist/`. The private shared package exports TypeScript source through `./*` → `./src/*.ts`; test modules are excluded from its public exports. It has no separate build or `dist/` directory. Vite bundles shared source into each app build, and Vitest reads the source directly. The published package includes the CLI, the entry document template, and the agent skill; consumers do not need the private workspace packages.

## Release

`.github/workflows/release.yml` publishes the package to the npm registry when a `v*` tag is pushed. It runs all CI checks first, and stops if the tag differs from the `package.json` version.

1. On an up-to-date `main`, run `npm version patch` (or `minor`, `major`, or a prerelease such as `prerelease --preid beta`). This commits the new version and makes the tag `v<version>`.
2. Run `git push --follow-tags`.
3. Watch the Release workflow in GitHub Actions. A prerelease version goes to the `next` dist-tag, so `npm install @accesstime/access-design` does not pick it.

To retry an unpublished version with an updated release workflow, open **Actions → Release → Run workflow**. Select `main` and enter the existing release tag, such as `v0.1.0`. The workflow tests and publishes the code at that tag. Rerunning an old job uses the old workflow; the manual run uses the updated workflow without moving the tag.

The release workflow uses the public npm registry and authenticates through Trusted Publishing (OIDC), without a stored npm token.

One-time setup for npm trusted publishing (OIDC):

1. Create or join the `accesstime` organization on npm and confirm that your account can publish packages in its scope. With Node.js 22.14 or later and npm 11.15 or later, run `npm login`. Stage a separate bootstrap archive with a different version, such as `0.0.0-bootstrap.0`, using `npm stage publish /path/to/bootstrap.tgz --access public --tag bootstrap`. This creates the package placeholder without reserving the release version. Keep the bootstrap stage unapproved until CI publishes the real release; rejecting the only stage before then can remove the placeholder and its Trusted Publisher settings.
2. On npmjs.com, open the settings for `@accesstime/access-design`. Add a trusted publisher: GitHub Actions, repository `Access-Time/access-design`, workflow `release.yml`, environment `npm`. Enable **Allow npm publish**. Complete the first trusted publish within two days of configuring it; otherwise, recreate the trusted publisher.
3. Commit the release files with `package.json` set to the first release version, `0.1.0`. Create its tag with `git tag -a v0.1.0 -m "Release 0.1.0"`, then run `git push --follow-tags`. The workflow builds and publishes the release through OIDC.
4. Optional: in the GitHub repository settings, add protection rules, such as required reviewers, to the `npm` environment.
