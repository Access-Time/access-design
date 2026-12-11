import { execFile } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname } from "node:path";
import { promisify } from "node:util";

// Shared by the specs that run git in temporary repositories.

/**
 * An environment that hides the contributor's git config and any GIT_* values
 * that a parent git process set, such as when the pre-push hook runs these specs.
 */
export function gitTestEnv(extra: Record<string, string> = {}): NodeJS.ProcessEnv {
  const env: NodeJS.ProcessEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (!key.startsWith("GIT_")) env[key] = value;
  }
  return {
    ...env,
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_CONFIG_NOSYSTEM: "1",
    GIT_CEILING_DIRECTORIES: dirname(tmpdir()),
    GIT_AUTHOR_NAME: "Test",
    GIT_AUTHOR_EMAIL: "test@example.com",
    GIT_COMMITTER_NAME: "Test",
    GIT_COMMITTER_EMAIL: "test@example.com",
    ...extra,
  };
}

/** Runs git in `cwd` and returns its trimmed stdout. It rejects when git fails. */
export async function git(cwd: string, args: string[], env: NodeJS.ProcessEnv = gitTestEnv()) {
  const { stdout } = await promisify(execFile)("git", args, { cwd, env });
  return stdout.trim();
}
