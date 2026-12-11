// Runs from the `prepare` script on `pnpm install`. It points git at
// `.githooks/`, so the pre-push hook runs `pnpm verify`. It keeps a hooks path
// that the contributor already set to a different folder.
// The package manager also runs `prepare` on `pack` and `publish`, and sets
// `npm_command` to that command. Then this script does nothing, so
// `pnpm test:package` does not set the hooks path again.
import { execFileSync } from "node:child_process";
import { realpathSync } from "node:fs";
import { resolve } from "node:path";
import { withoutLocalGitEnv } from "./gitEnv.mjs";

const HOOKS_PATH = ".githooks";
// A GIT_DIR from a parent git process, such as another repository's hook, would
// point these git calls at that repository. Find the repository from the folder.
const gitEnv = withoutLocalGitEnv();

/**
 * Returns the trimmed output, or null when git is missing or the command fails.
 * @param {string[]} args
 * @returns {string | null}
 */
function git(args) {
  try {
    return execFileSync("git", args, { env: gitEnv, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

/**
 * Resolves a path, and follows symlinks when the path exists.
 * @param {string} path
 */
function realOrResolved(path) {
  try {
    return realpathSync(path);
  } catch {
    return resolve(path);
  }
}

const packing = process.env.npm_command === "pack" || process.env.npm_command === "publish";

// Outside a git work tree, such as a package install, there is nothing to set.
// Below the top folder, this package is inside another repository, so leave it alone.
if (
  !packing &&
  git(["rev-parse", "--is-inside-work-tree"]) === "true" &&
  git(["rev-parse", "--show-prefix"]) === ""
) {
  const top = git(["rev-parse", "--show-toplevel"]) ?? process.cwd();
  // `git config --get` fails when the key is unset. `--type=path` expands `~/`.
  const current = git(["config", "--type=path", "--get", "core.hooksPath"]);
  if (current === null) {
    if (git(["config", "core.hooksPath", HOOKS_PATH]) !== null) {
      console.log(
        `prepare: set core.hooksPath=${HOOKS_PATH} for all worktrees of this repository, so hooks in .git/hooks/ no longer run.`,
      );
    }
  } else if (realOrResolved(resolve(top, current)) !== realOrResolved(resolve(top, HOOKS_PATH))) {
    console.log(
      `prepare: kept core.hooksPath=${current}, so ${HOOKS_PATH}/pre-push is not active. Run \`pnpm verify\` before you push.`,
    );
  }
}
