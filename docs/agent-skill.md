# Agent operating skill

Status: delivered in ticket 07. The package ships one skill for Codex and Claude Code at `skills/access-design/`. Rendering, sizing, and validation rules are in [rendering.md](rendering.md), [screen-sizing.md](screen-sizing.md), and [validation.md](validation.md).

## Contents

| Path | Purpose |
| --- | --- |
| `skills/access-design/SKILL.md` | The skill. It teaches agents to author, validate, inspect, and revise designs in a design folder. |
| `skills/access-design/example/.design/` | A small valid design folder that the skill quotes. It has mobile and desktop screens, a nested page, a library page, and a shared stylesheet, font (Pacifico, SIL OFL 1.1, license beside the font), and image. |

The skill is self-contained. It does not refer to this repository, machine paths, or tools of one agent host.

## Discovery

Both agents read the `name` and `description` frontmatter. The name `access-design` follows the [Agent Skills specification](https://agentskills.io/specification): lowercase letters, digits, and hyphens, at most 64 characters, equal to the folder name. The description has fewer than 1,024 characters and no angle brackets.

| Agent | Project location | Personal location | Source |
| --- | --- | --- | --- |
| Claude Code | `.claude/skills/access-design/SKILL.md` | `~/.claude/skills/access-design/SKILL.md` | [Claude Code skills](https://code.claude.com/docs/en/skills), "Where skills live" |
| Codex | `.agents/skills/access-design/SKILL.md` (in the current folder, its parent, or the repository root) | `$HOME/.agents/skills/access-design/SKILL.md` | [Build skills](https://learn.chatgpt.com/docs/build-skills) (redirect target of `developers.openai.com/codex/skills`) |

Both agents detect added and changed skill files in a running session. Claude Code: "If a new skill doesn't appear, run `/reload-skills`." Codex: "If an update doesn't appear, restart Codex." The sources were checked on 2026-11-27.

## Install and update

The package is not published on the npm registry. The skill therefore tells agents to run `npx --no access-design ...`. With `--no`, npx uses the project's installed package and never downloads another package with the same name.

1. In this repository, run `npm ci`, `npm run build`, and `npm pack`. This makes `access-design-<version>.tgz`.
2. In the consumer project, run `npm install --save-dev <path-to>/access-design-<version>.tgz`.
3. Copy the skill folder from the installed package:
   - Claude Code: `mkdir -p .claude/skills && cp -R node_modules/access-design/skills/access-design .claude/skills/`
   - Codex: `mkdir -p .agents/skills && cp -R node_modules/access-design/skills/access-design .agents/skills/`
4. To update, install the new package file, delete the copied skill folder, and copy it again.

A copy keeps the skill available when `node_modules` is removed. A symbolic link to `node_modules/access-design/skills/access-design` also works, but it breaks when the package is uninstalled.

## Tests

`tests/agentSkill.spec.ts` stops the skill from drifting from the product:

- The frontmatter meets the discovery rules above.
- Each command in a shell block of `SKILL.md` uses `npx --no access-design` and a delivered form. Each validate command exits 0 in `example/`, and each serve form starts a viewer.
- Each code block introduced by an `example/...` path appears verbatim in that example file.
- `access-design validate` reports 0 errors and 0 warnings for the example folder.
- The viewer shows every example screen with its name and size, loads the shared font and image, and has no failed request.
- `npm pack` includes the skill and its example folder.

`tests/package/installedPackage.spec.ts` (`npm run test:package`) installs the packed package in a new project and runs the two copy commands of "Install or update" from the installed `SKILL.md`. The package `README.md` must give the same commands.

## Evaluation

Ticket 07 evaluated the skill in disposable consumer projects that installed the package from a packed file and copied the skill with the steps above. The tasks, logs, and screenshots are in the ticket notes, not in this repository. Results on 2026-11-27 (macOS):

| Environment | Found the skill | Authored and validated | Inspected in the viewer | Applied feedback |
| --- | --- | --- | --- | --- |
| Manual, following only `SKILL.md` | Not applicable | Yes, including invalid metadata, a root-relative link, a case mismatch, `100vh`, and a moved screen | Yes, with Playwright | Yes, while the viewer stayed open (visible after 0.2 s, no reload) |
| Claude Code 2.1.332, `claude -p` | Yes (`.claude/skills/`) | Yes | Yes, with Playwright. It found and fixed a clipped mobile screen. | Yes |
| Codex CLI 0.172.0, `codex exec -s workspace-write` | Yes (`.agents/skills/`) | Yes | No. The sandbox stopped Chromium (`Permission denied (1100)`). Codex reported that it did not see the result. | Yes, by source edits |

An independent inspection of the Codex result found its desktop footer clipped at the bottom edge, although validation passed. Browser inspection from Codex outside its default macOS sandbox is not verified.
