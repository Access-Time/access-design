# Access Design

Access Design shows the HTML and CSS screens of a `.design/` folder on a browser canvas. You write designs as ordinary files. The local viewer follows each saved file. The `validate` command finds authoring errors. Neither command changes the folder.

This package is version 0.0.0. It contains the prebuilt viewer, the CLI, the agent skill for Codex and Claude Code, and the format and command documentation.

## Requirements

- Node.js 22 or later (`engines`: `>=22`). Tested with Node.js 22.22.0 and 24.5.0. Node.js 20 is not supported: it is past its end of life, and the `parse5` dependency chain needs 20.19 or later.
- npm 7 or later, for `npx --no`.
- A Chromium-based browser for the viewer. The viewer needs CSS `@scope` and constructable stylesheets (Chromium 118 or later). Only Chromium on macOS is tested.

## Install

The package is not published on the npm registry. Make a package file from the Access Design source, and install that file.

1. In the Access Design source folder, run `npm ci`, `npm run build`, and `npm pack`. This makes `access-design-<version>.tgz`. (`npm pack` also builds again before it packs, so the file never holds an old build.)
2. In your project, run `npm install --save-dev <path-to>/access-design-<version>.tgz`.
3. Optional: copy the agent skill into the project.
   - Claude Code: `mkdir -p .claude/skills && cp -R node_modules/access-design/skills/access-design .claude/skills/`
   - Codex: `mkdir -p .agents/skills && cp -R node_modules/access-design/skills/access-design .agents/skills/`
4. To update, install the new package file. Then delete the copied skill folder and copy it again.

Use `npx --no access-design`. With `--no`, npx runs the installed package and never downloads a different package with the same name.

## Commands

```sh
npx --no access-design .design              # serve the viewer at http://127.0.0.1:4317/
npx --no access-design .design --port 0     # serve the viewer on any free port
npx --no access-design validate .design     # check the folder
```

The design folder argument is optional. It defaults to `./.design`. A design folder named `validate` must be given as `./validate`. `--help` prints the usage (run it as `node_modules/.bin/access-design --help`, because npx keeps `--help` for itself).

### Serve

- The viewer listens on 127.0.0.1 only. The default port is 4317. `--port 0` uses any free port.
- It prints `Access Design is serving <folder>` and `Open http://127.0.0.1:<port>/`. Open that URL in the browser.
- It runs until it gets Ctrl+C (SIGINT) or SIGTERM. Then it closes all connections and the folder watcher, and exits with code 0.
- If the port is in use, it prints `access-design: Port <port> is already in use. Choose another port with --port <number>, or use --port 0 for any free port.` and exits with code 1. It does not stop or replace the program on that port. A program that listens on all interfaces also makes the port busy. A program that listens only on IPv6 `::1` does not, so always open the printed 127.0.0.1 URL, not `localhost`.
- If the folder does not exist, it prints `access-design: Design folder not found: <path>` and exits with code 1. It does not create the folder.
- The local process answers only GET and HEAD requests. Other methods get status 405.

### Validate

| Exit code | Meaning |
| --- | --- |
| `0` | No errors. Warnings can be present. |
| `1` | One or more errors. |
| `2` | Usage error: an unknown option, more than one folder, or a folder path that does not exist. |

Each problem is one line: `<path>[:<line>:<column>]: <severity> <code>: <message>`. The path is relative to the design folder. A summary line follows. Validation does not check layout or appearance. Inspect the screens in the viewer too. [docs/validation.md](docs/validation.md) has the codes and the exact checks.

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

- Folders below `screens/` are pages. Empty folders are pages too. There is no workspace file, registry, or coordinate file.
- The `<title>` names the screen. Without a title, the filename is used.
- Optional size metadata, in CSS pixels without a unit:

  ```html
  <meta name="access-design-width" content="390">
  <meta name="access-design-height" content="844">
  ```

- Each axis resolves separately: metadata, then a definite CSS `width` or `height` on `html` or `body`, then 1920 × 1080.
- References to stylesheets, fonts, and images are relative to the file that contains them, and must stay inside the design folder.
- The viewer places screens automatically in one row, grouped by page and sorted by path. You cannot drag screens to new positions.

The skill example `skills/access-design/example/.design/` is a complete small folder.

## Documentation

| Document | Contents |
| --- | --- |
| [skills/access-design/SKILL.md](skills/access-design/SKILL.md) | Agent instructions: author, validate, inspect, and revise designs. |
| [docs/screen-sizing.md](docs/screen-sizing.md) | Screen names, size metadata, and size resolution (contract version 1). |
| [docs/validation.md](docs/validation.md) | The `validate` command: exit codes, output, codes, and checks (contract version 1). |
| [docs/pages-and-placement.md](docs/pages-and-placement.md) | Pages, order, filters, and automatic placement. |
| [docs/rendering.md](docs/rendering.md) | How a screen renders, and the CSS and HTML support limits. |
| [docs/canvas.md](docs/canvas.md) | The Pages panel, pan, zoom, Fit, and focus. |
| [docs/live-updates.md](docs/live-updates.md) | Live updates, partial saves, and larger-folder measurements. |
| [docs/agent-skill.md](docs/agent-skill.md) | Skill discovery, installation, and evaluation. |
| [docs/acceptance.md](docs/acceptance.md) | What this version verifies, and the known limits. |
| [dist/viewer/THIRD-PARTY-LICENSES.md](dist/viewer/THIRD-PARTY-LICENSES.md) | Notices for React and the Lucide icon shapes in the viewer. |

The documents mention source paths such as `src/` and `tests/`. Those folders are in the source repository, not in the package.

## Known limits

- Only Chromium on macOS is tested. Linux and Windows folder watching are not tested.
- The viewer has no URL for one page or screen. Choose them in the Pages panel.
- Fit on hundreds of screens gives a zoom near 0%, because placement uses one row. Choose a page in the Pages panel.
- An edit to a stylesheet that every screen uses renders every screen again. At 1000 screens this took 40 s on one test machine. No performance target is set.
- `vw`, `vh`, and viewport media queries use the viewer window, not the screen frame.

[docs/acceptance.md](docs/acceptance.md) lists every limit and unverified item.

## Develop

In the source repository:

```sh
npm ci
npm run typecheck
npm test               # builds, then runs the Playwright suite
npm run test:package   # packs, installs into a temporary project, and tests the installed package
```

Set `ACCESS_DESIGN_REFERENCE_DIR` to the approved prototype folder to run the visual comparison. Set `ACCESS_DESIGN_TEST_NODE` to a Node.js executable to run the packed-install test with that runtime.
