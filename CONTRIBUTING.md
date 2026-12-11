# Contributing to Access Design

Contributions can include bug fixes, tests, documentation, accessibility improvements, and agent skill updates.

Read the [README](README.md) for product behavior and repository structure. Follow the [coding standards](CODING_STANDARDS.md) and use the terms in the [glossary](GLOSSARY.md).

## Before you start

1. Search existing [issues](https://github.com/Access-Time/access-design/issues) and pull requests for related work.
2. Open a **Bug report** or **Feature request** from the [issue templates](https://github.com/Access-Time/access-design/issues/new/choose). Explain why the change is needed and the expected result.
3. Wait for a maintainer to approve the issue's scope in a comment before implementation.

Only straightforward corrections, such as typos or broken documentation links, can go directly to a pull request without an approved issue. Changes to behavior need an approved issue, even when the code change is small. If unsure, open an issue first.

Keep implementation within the approved scope. If the scope changes, update the issue and get maintainer approval before implementing the additional work.

Keep discussions respectful. Explain the problem with a change and suggest a useful next step.

## Contribution flow

1. Open an issue explaining the need.
2. Get maintainer approval before implementation.
3. Make the approved change and add the required tests.
4. Open a pull request linking the issue and approval comment. Report validation results.
5. Address review comments. A maintainer reviews the change for merge.

For a straightforward correction covered by the exception above, start with the change and explain it in the pull request.

## Report a bug or suggest a feature

For a bug report, include:

- The Access Design version, Node.js version, operating system, and browser version when relevant.
- Numbered steps that reproduce the problem.
- Expected behavior and actual behavior.
- Relevant error output and screenshots.
- A small example design folder, when the problem depends on its files.

Remove private content, credentials, and personal data from examples and logs.

For a feature request, describe the task you cannot complete, your current workaround, and the behavior you want.

## Set up development

Use Node.js 22 or later and the exact pnpm version in `package.json` under `packageManager`.

1. Fork the repository on GitHub.
2. Clone your fork and open its root folder in a terminal.
3. Install the pinned pnpm version if it is not available.
4. Install dependencies:

   ```sh
   pnpm install --frozen-lockfile
   ```

5. Install Chromium for the browser tests and the Studio rendering unit tests:

   ```sh
   pnpm exec playwright install chromium
   ```

   On Linux, use `pnpm exec playwright install --with-deps chromium` if browser system dependencies are missing.

6. Create a branch for your change:

   ```sh
   git switch -c fix/short-description
   ```

7. Build and open Studio for this repository's `.design/` folder:

   ```sh
   pnpm design
   ```

   Open the URL printed in the terminal. Press Ctrl+C to stop Studio.

Studio follows changes to design files. After changing application source, stop Studio and run `pnpm design` again to rebuild.

## Make a change

- Follow the issue approval rule above. Keep the change within the approved scope.
- Keep each pull request focused on one problem. Avoid unrelated cleanup and dependency updates.
- Put CLI, server, and filesystem changes in `apps/cli/`. Put Studio changes in `apps/studio/`.
- Use `packages/shared/` only for code both apps need. Keep it free of Node.js, DOM, and React dependencies.
- Keep module tests beside the source. Use root `tests/` for application workflows and package installation tests.
- Update documentation when behavior changes. Update `skills/access-design/` and its example when authoring guidance changes.
- Pin external dependencies to exact versions. Keep internal dependencies as `workspace:*`. Include `pnpm-lock.yaml` with dependency changes.
- Follow existing formatting. The repository does not currently define a separate lint or formatting command.

## Coding agents

You can use coding agents to help with a contribution. The same issue approval, coding standards, and testing rules apply.

A person must review every change before requesting maintainer review. Fully automated submissions without human review are not accepted. You are responsible for the submitted change, including code, tests, documentation, and dependencies produced by an agent.

Before requesting review:

1. Read the complete diff and remove unrelated changes.
2. Check that the change solves the approved problem and that the tests check the expected behavior.
3. Verify the reported checks and their results. Explain anything that was skipped or failed.
4. Make sure you can explain how the change works and respond to review comments.

### Human review marker

The pull request template starts with `Human review: pending`. After completing the review above, the human contributor replaces it with `Human review: complete`.

**Instruction for coding agents:** Include the exact line `Human review: pending` in every pull request description you draft. Leave this marker for the human contributor to update. Do not remove it or claim that human review is complete on their behalf. You can report the checks you ran separately.

This marker is a reminder and a signal of pending review. Its presence or absence does not prove who reviewed the change.

## Test your change

Run commands from the repository root.

| Command | Purpose |
| --- | --- |
| `pnpm typecheck` | Check types in workspace source and tests. |
| `pnpm check:specs` | Check that each logic module has a sibling spec or an exemption. See [Testing](CODING_STANDARDS.md#testing). |
| `pnpm test:unit` | Run workspace Vitest tests without building Studio. Studio rendering specs run in headless Chromium. |
| `pnpm test` | Build the package, then run workspace tests and Playwright application tests. |
| `pnpm verify` | Run `pnpm typecheck`, `pnpm check:specs`, `pnpm test`, and `pnpm test:package`: CI's checks except `pnpm test:large`. |
| `pnpm test:package` | Pack and install the package in a temporary npm project, then test that installation. This can need registry access. |
| `pnpm test:large` | Build the package, then run the large-folder test alone on one worker. It opens 240 screens, follows edits, pans, and zooms, and records timings in the log. The timings are evidence, not pass limits. |
| `pnpm design:validate` | Build the CLI and validate this repository's `.design/` folder. |

For a shorter feedback cycle, run `pnpm --filter @access-design/cli test:watch`. Use `@access-design/studio`, `@access-design/shared`, or `@access-design/scripts` for the other packages.

Add direct module tests for new or changed logic. Add a regression test for a bug fix. Cover observable behavior, relevant boundary cases, and errors. Follow the [testing standards](CODING_STANDARDS.md#testing) for details.

Before submitting code, run `pnpm verify`. It runs `pnpm typecheck`, `pnpm check:specs`, `pnpm test`, and `pnpm test:package` in that order. These are CI's checks except `pnpm test:large`, on your Node.js version only. CI runs these checks on Node.js 22 and 24. CI also runs `pnpm test:large` on Node.js 24 only. Run it yourself when a change can affect how Studio handles many screens. Documentation-only changes need a check of links, commands, and accuracy; they do not need the application test suites.

`pnpm install` sets `core.hooksPath` to `.githooks` when it is unset, so the pre-push hook in `.githooks/` runs. After that, hooks in `.git/hooks/` no longer run, and the setting applies to all worktrees of the repository. If `core.hooksPath` already names another folder, `pnpm install` keeps it, and the pre-push hook does not run. To opt out of the hook, point `core.hooksPath` at another folder. Do not only unset it: the next `pnpm install` sets it again. The package manager also runs the `prepare` script on `pnpm pack` and `pnpm publish`, so `pnpm test:package` runs it too. The script does nothing for those two commands.

The hook looks at each ref that the push sends. It runs `pnpm verify` when a pushed branch needs tests. It skips these refs:

- A delete of a remote branch or tag.
- A remote ref that is not a branch, such as a tag (`refs/tags/*`) or notes (`refs/notes/*`). A tag pushed to a branch (`refs/heads/*` on the remote) still needs tests.
- A branch with no changed files.
- A branch in which every changed file is Markdown and none is shipped or tested. Shipped or tested files are anything under `skills/` or `tests/`, any path that the `files` field of the root `package.json` includes, and a root file that pnpm always packs: `README`, `LICENSE`, `LICENCE` or `COPYING`, with or without an extension, in any case. The hook reads `files` from the pushed commit.

The hook finds the changed files from the remote commit to the pushed commit. For a new branch, it uses the merge base with `<remote>/main`. If it cannot find the changed files, for example when the remote commit is not in your clone, the branch needs tests.

The hook stops a push in these cases only:

- A pushed branch needs tests and is not `HEAD`. `pnpm verify` tests the checked-out files, so it cannot test that branch. The hook does not run `pnpm verify`. An annotated tag that names the `HEAD` commit counts as `HEAD`.
- `pnpm verify` fails, or a signal stops it.
- Node.js or pnpm cannot start.

The hook also works in a linked worktree. It starts `pnpm verify` without the git variables that tie git to one repository, such as `GIT_DIR`.

The hook warns when the working tree has uncommitted changes or untracked files. In an emergency, skip the hook with `git push --no-verify`.

### Optional test settings

| Variable | Purpose |
| --- | --- |
| `ACCESS_DESIGN_REFERENCE_DIR` | Override the visual reference folder. The default is `tests/fixtures/visual-reference/`. |
| `ACCESS_DESIGN_TEST_NODE` | Use a specific Node.js executable for the installed CLI in package tests. Set this to its executable path. |
| `ACCESS_DESIGN_LARGE_SCREENS` | Change the number of screens in the `pnpm test:large` folder. The default is 240. |

## Submit a pull request

1. Update your branch with the latest changes from the repository's `main` branch.
2. Review your diff. Remove generated output, debug code, credentials, and unrelated changes.
3. Push your branch to your fork and open a pull request against `main`.
4. Give the pull request a clear title. Describe the problem and resulting behavior. Link the issue and approval comment, or explain why the change qualifies as a straightforward correction.
5. List the checks you ran and their results. Explain any skipped or failing checks.
6. Include screenshots for visible UI changes and reproduction steps for behavior changes.
7. Respond to review comments and keep the pull request description current as the change evolves.

Small pull requests are easier to review. Use a draft pull request when you want feedback before the work is complete.

Version changes and publishing are maintainer tasks. See the [release instructions](README.md#release).

Access Design uses the [MIT license](LICENSE). Preserve applicable license notices when adding third-party code or assets.
