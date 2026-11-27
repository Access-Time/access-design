# Access Design

Access Design lets coding agents make quick UI designs in HTML and CSS, a format they already know well. The designs stay in your project, in a `.design/` folder beside the code that they describe.

Use it to try ideas and iterate on the designs of smaller projects without Figma or another design tool:

1. Ask Claude Code or Codex for a screen. The agent writes ordinary HTML and CSS files.
2. Review all screens together on a local canvas. The canvas updates when a file changes.
3. Give feedback. The agent edits the files, and you see the result at once.

The package contains the local viewer, a `validate` command that finds authoring errors, and an agent skill that teaches Codex and Claude Code the folder format. Neither command changes your files.

![The Access Design viewer. The Pages panel lists each page folder and its screens. The canvas shows every screen of the design folder at its own size.](media/canvas-all-pages.webp)

*The skill's example folder in the viewer. Each folder below `screens/` is a page, and each HTML file is a screen.*

## Requirements

Node.js 22 or later.

## Install and run the release

The npm package includes the built viewer and CLI. You do not need to clone this repository or build the source.

### Install globally

1. Install the latest release:

   ```sh
   npm install --global access-design@latest
   ```

2. From your project's root folder, install the agent skill from GitHub with the [skills](https://github.com/vercel-labs/skills) CLI (Node.js 22.20 or later):

   ```sh
   npx --yes skills add Access-Time/access-design --skill access-design
   ```

   Follow the prompts to choose your coding agents. Add `--global` to make the skill available across projects. This installs the skill from the repository's default branch. Skip this step if you only need the viewer and validator.

3. Ask your agent to create a design. For example:

   > Use the access-design skill to create a sign-in page with mobile and desktop screens.

4. From your project's root folder, start the viewer after the agent creates the `.design/` folder:

   ```sh
   access-design
   ```

   Open the URL printed in the terminal. The viewer follows saved changes. Press Ctrl+C to stop it.

5. To check the design folder for authoring errors, run:

   ```sh
   access-design validate
   ```

Both commands use `.design/` in the current folder by default. To update the global installation, run the install command again.

### Install in a project

Use a project installation to keep the package version with your project and install the bundled agent skill.

Run these steps from your project's root folder.

1. Install Access Design as a development dependency:

   ```sh
   npm install --save-dev access-design
   ```

   Or, with pnpm:

   ```sh
   pnpm add -D access-design
   ```

2. Add the agent skill for Claude Code and Codex with the [skills](https://github.com/vercel-labs/skills) CLI (Node.js 22.20 or later):

   ```sh
   npx --yes skills add ./node_modules/access-design
   ```

   The skill teaches your agent how to create and edit design screens. Follow the prompts to choose your coding agents. Skip this step if you only need the viewer and validator.

3. Ask your agent to create a design. For example:

   > Use the access-design skill to create a sign-in page with mobile and desktop screens.

4. Start the viewer after the agent creates the `.design/` folder:

   ```sh
   npx --no access-design .design
   ```

   Open the URL printed in the terminal. Keep the viewer running as the agent edits the screens. Press Ctrl+C to stop it.

With `--no`, npx runs the version installed in the project and never downloads another one.

### Update a project installation

1. Update the package with your project's package manager:

   ```sh
   npm install --save-dev access-design@latest
   ```

   Or, with pnpm:

   ```sh
   pnpm add -D access-design@latest
   ```

2. If you installed the agent skill, run the `skills add` command from step 2 again to refresh it.

## Commands

Run commands from your project's root folder.

| Command | What it does |
| --- | --- |
| `access-design` | Serve the viewer for `.design/` at `http://127.0.0.1:4317/`. |
| `access-design path/to/design` | Serve the viewer for another design folder. |
| `access-design --port 4320` | Use a specific port. |
| `access-design --port 0` | Use any free port. Open the URL printed in the terminal. |
| `access-design validate` | Check `.design/` for authoring errors. |
| `access-design validate path/to/design` | Check another design folder. |
| `access-design --help` | Print usage. |

## Use the viewer

- Click a page in the Pages panel to show only that page and its nested pages. Click **All pages** to show every screen again.
- Click a screen row to focus that screen. The canvas centres it at up to 100%, and the frame gets a blue outline.
- Each frame label shows the screen name (from `<title>`) and its resolved size.
- Drag the background or a screen to pan. Scroll or use the arrow keys to pan too.
- Use **−** and **+**, or Ctrl/Cmd and scroll, to zoom. **Fit** shows all visible screens. Escape clears the focus.
- Opening or closing the Pages panel does not move the view.
- Clicks, links, and forms inside screens do nothing, so a drag never changes a screen.

![A focused mobile screen at 78% zoom. Its row in the Pages panel and its frame are highlighted, and its label shows "Sign in · Mobile" and "390 × 844".](media/canvas-focus.webp)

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

The skill example `skills/access-design/example/.design/` is a complete small folder. Here is its **Sign in** page in the viewer. The page includes its nested page **Reset password**, and each screen keeps its own size:

![The Sign in page chosen in the Pages panel. The canvas shows "Sign in · Desktop" at 1440 × 900, "Sign in · Mobile" at 390 × 844, and "Reset password · Mobile" from the nested page.](media/canvas-page.webp)

## Develop from source

Development needs pnpm 10 (`packageManager` in `package.json` pins the version). In the source repository:

```sh
pnpm install
pnpm typecheck
pnpm test               # builds, then runs the Playwright suite
pnpm test:package       # packs, installs into a temporary npm project, and tests the installed package
pnpm skill:link         # links skills/access-design into .claude/skills/ and .agents/skills/ for this repo
pnpm design             # builds, then serves this repo's own .design/ folder
```

## Release

`.github/workflows/release.yml` publishes the package to the npm registry when a `v*` tag is pushed. It runs all CI checks first, and stops if the tag differs from the `package.json` version.

1. On an up-to-date `main`, run `npm version patch` (or `minor`, `major`, or a prerelease such as `prerelease --preid beta`). This commits the new version and makes the tag `v<version>`.
2. Run `git push --follow-tags`.
3. Watch the Release workflow in GitHub Actions. A prerelease version goes to the `next` dist-tag, so `npm install access-design` does not pick it.

The workflow uses npm trusted publishing (OIDC), so the repository stores no npm token. One-time setup:

1. npm configures trusted publishers in the settings of an existing package. Publish the first version by hand: `npm login`, then `npm publish --access public` in a clean checkout of the release commit.
2. On npmjs.com, open the package settings. Add a trusted publisher: GitHub Actions, repository `Access-Time/access-design`, workflow `release.yml`, environment `npm`.
3. Optional: in the GitHub repository settings, add protection rules, such as required reviewers, to the `npm` environment.
