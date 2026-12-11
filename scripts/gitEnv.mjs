import { execFileSync } from "node:child_process";

/**
 * Returns a copy of `env` without the variables that tie git to one repository,
 * as `git rev-parse --local-env-vars` lists them, such as GIT_DIR and
 * GIT_INDEX_FILE. git sets some of these for a hook. A process that starts with
 * them, and runs git in another repository, reads the wrong repository.
 * When git cannot list them, it returns an unchanged copy, because then the
 * callers cannot run git either.
 * @param {NodeJS.ProcessEnv} [env]
 * @returns {NodeJS.ProcessEnv}
 */
export function withoutLocalGitEnv(env = process.env) {
  const copy = { ...env };
  let names = "";
  try {
    names = execFileSync("git", ["rev-parse", "--local-env-vars"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    });
  } catch {
    return copy;
  }
  for (const name of names.split("\n")) {
    if (name !== "") delete copy[name];
  }
  return copy;
}
