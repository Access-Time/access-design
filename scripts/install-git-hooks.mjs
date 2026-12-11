// Runs from the `prepare` script on `pnpm install`. It points git at
// `.githooks/`, so the pre-push hook runs `pnpm verify`. It keeps a hooks path
// that the contributor already set to a different folder.
import { execFileSync } from "node:child_process";

const HOOKS_PATH = ".githooks";

// Returns the trimmed output, or null when git is missing or the command fails.
function git(args) {
  try {
    return execFileSync("git", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

// Outside a git work tree, such as a package install, there is nothing to set.
if (git(["rev-parse", "--is-inside-work-tree"]) === "true") {
  // `git config --get` fails when the key is unset.
  const current = git(["config", "--get", "core.hooksPath"]);
  if (current === null) {
    git(["config", "core.hooksPath", HOOKS_PATH]);
  } else if (current !== HOOKS_PATH) {
    console.log(
      `prepare: kept core.hooksPath=${current}, so ${HOOKS_PATH}/pre-push is not active. Run \`pnpm verify\` before you push.`,
    );
  }
}
