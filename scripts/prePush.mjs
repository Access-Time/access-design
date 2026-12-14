import { execFileSync, spawnSync } from "node:child_process";
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { withoutLocalGitEnv } from "./gitEnv.mjs";

// Decides what `.githooks/pre-push` does, and does it. git starts the hook in the
// top folder of the work tree, with the remote name as the first argument and one
// line per pushed ref on stdin:
//   <local ref> <local sha> <remote ref> <remote sha>
// A sha of only zeros means "none": a delete, or a branch new to the remote.

/**
 * @typedef {{ localRef: string, localSha: string, remoteRef: string, remoteSha: string }} PushedRef
 * @typedef {{ action: "skip" } | { action: "docs-only" } | { action: "verify" } | { action: "not-checked-out", ref: string }} PushPlan
 */

/** @param {string} sha */
function isZero(sha) {
  return /^0+$/.test(sha);
}

/**
 * Parses the lines that git writes to the hook's stdin. It ignores blank lines.
 * @param {string} input
 * @returns {PushedRef[]}
 */
export function parsePushedRefs(input) {
  return input
    .split("\n")
    .filter((line) => line.trim() !== "")
    .map((line) => {
      const [localRef = "", localSha = "", remoteRef = "", remoteSha = ""] = line.trim().split(/\s+/);
      return { localRef, localSha, remoteRef, remoteSha };
    });
}

/**
 * Reads the `files` field of the root `package.json` in the commit `sha`, which is
 * the commit that the push sends. It returns null when the file or the field cannot
 * be read, so that no Markdown file counts as safe to skip.
 * @param {string} cwd
 * @param {string} sha
 * @returns {string[] | null}
 */
export function readPackageFiles(cwd, sha) {
  const text = git(cwd, ["show", `${sha}:package.json`]);
  if (text === null) return null;
  try {
    /** @type {unknown} */
    const pkg = JSON.parse(text);
    const files = pkg && typeof pkg === "object" && "files" in pkg ? pkg.files : undefined;
    if (!Array.isArray(files) || !files.every((entry) => typeof entry === "string")) return null;
    return files;
  } catch {
    return null;
  }
}

/**
 * Tells whether a repository path is shipped in the package or read by a test.
 * These are a root file that the package manager always packs (README, LICENSE,
 * LICENCE or COPYING, with or without an extension, in any case), anything under
 * `skills/` or `tests/`, and any path that an entry of `packageFiles` (the
 * `package.json` `files` field) includes. An entry with glob characters, or a
 * missing `files` field, counts as including every path.
 * @param {string} file
 * @param {readonly string[] | null} packageFiles
 */
export function isShippedOrTested(file, packageFiles) {
  if (/^(readme|licen[cs]e|copying)(\.|$)/i.test(file)) return true;
  if (file.startsWith("skills/") || file.startsWith("tests/")) return true;
  if (packageFiles === null) return true;
  return packageFiles.some((entry) => {
    if (/[*?[\]{}!]/.test(entry)) return true;
    const path = entry.replace(/^\.?\//, "").replace(/\/+$/, "");
    return path === "" || path === "." || file === path || file.startsWith(`${path}/`);
  });
}

/**
 * Tells whether a push that changes only these files can skip `pnpm verify`.
 * Every file must be Markdown, and none may be shipped or tested.
 * @param {readonly string[]} files
 * @param {readonly string[] | null} packageFiles
 */
export function isDocsOnly(files, packageFiles) {
  return files.every((file) => file.endsWith(".md") && !isShippedOrTested(file, packageFiles));
}

/**
 * Runs git in `cwd` and returns its trimmed output, or null when it fails.
 * @param {string} cwd
 * @param {string[]} args
 */
function git(cwd, args) {
  try {
    return execFileSync("git", args, { cwd, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return null;
  }
}

/**
 * Lists the files that a pushed ref changes. For a branch that is new to the
 * remote, it compares with the merge base of `<remote>/main`. It returns null
 * when there is nothing to compare with, so the caller runs verify to be safe.
 * Renames show as a delete and an add, so a rename from code to Markdown is code.
 * @param {string} cwd
 * @param {string} remote
 * @param {PushedRef} ref
 */
function changedFiles(cwd, remote, ref) {
  const base = isZero(ref.remoteSha) ? git(cwd, ["merge-base", `refs/remotes/${remote}/main`, ref.localSha]) : ref.remoteSha;
  if (base === null) return null;
  const output = git(cwd, ["diff", "--name-only", "--no-renames", "-z", base, ref.localSha]);
  if (output === null) return null;
  return output.split("\0").filter((file) => file !== "");
}

/**
 * Decides what the hook does for the pushed refs of the repository at `cwd`.
 * @param {{ cwd: string, remote: string, refs: readonly PushedRef[], head: string | null }} options
 * @returns {PushPlan}
 */
export function planPush({ cwd, remote, refs, head }) {
  let verify = false;
  let docsOnly = false;
  for (const ref of refs) {
    if (isZero(ref.localSha)) continue; // A delete sends no commits.
    // Only a branch gets code to test. Tags, notes and other refs do not.
    if (!ref.remoteRef.startsWith("refs/heads/")) continue;

    const files = changedFiles(cwd, remote, ref);
    if (files !== null) {
      if (files.length === 0) continue; // Nothing changed.
      if (isDocsOnly(files, readPackageFiles(cwd, ref.localSha))) {
        docsOnly = true;
        continue;
      }
    }

    // verify tests the checked-out files, so it cannot test another commit.
    // An annotated tag sends its tag object, so compare the commit that it names.
    const commit = git(cwd, ["rev-parse", "--verify", "-q", `${ref.localSha}^{commit}`]);
    if (commit === null || commit !== head) return { action: "not-checked-out", ref: ref.localRef };
    verify = true;
  }
  if (verify) return { action: "verify" };
  return docsOnly ? { action: "docs-only" } : { action: "skip" };
}

/**
 * Runs the hook in `cwd` and returns its exit code.
 * @param {string} cwd
 * @param {string} remote
 * @param {string} input
 */
function runHook(cwd, remote, input) {
  const plan = planPush({
    cwd,
    remote,
    refs: parsePushedRefs(input),
    head: git(cwd, ["rev-parse", "HEAD"]),
  });
  switch (plan.action) {
    case "skip":
      return 0;
    case "docs-only":
      console.error(
        "pre-push: only Markdown files that are not shipped or tested changed, so the tests are skipped for this docs-only push.",
      );
      return 0;
    case "not-checked-out":
      console.error(`pre-push: ${plan.ref} is not checked out, and verify tests the checked-out files.`);
      console.error("pre-push: check out that branch first. In an emergency, push with `git push --no-verify`.");
      return 1;
    case "verify":
      break;
  }

  const status = git(cwd, ["status", "--porcelain"]);
  if (status !== null && status !== "") {
    console.error(
      "pre-push: warning: the working tree has uncommitted changes or untracked files, and verify tests the working tree.",
    );
  }
  console.error("pre-push: running pnpm verify (CI's checks except pnpm test:large, on your Node.js version only)");
  // On Windows, pnpm is a `pnpm.cmd` file, which only a shell can start.
  // git sets GIT_DIR for the hook in a linked worktree. The specs that verify runs
  // use git in other repositories, so pnpm must start without it.
  const result = spawnSync("pnpm", ["verify"], {
    cwd,
    env: withoutLocalGitEnv(),
    stdio: ["ignore", "inherit", "inherit"],
    shell: process.platform === "win32",
  });
  if (result.error) {
    console.error(`pre-push: could not start pnpm: ${result.error.message}`);
    return 1;
  }
  if (result.status !== 0) {
    console.error("pre-push: pnpm verify failed, so the push stopped. In an emergency, use `git push --no-verify`.");
    return 1;
  }
  return 0;
}

/** Tells whether Node started this file, also through a symlink. */
function isEntry() {
  const script = process.argv[1];
  if (!script) return false;
  try {
    return realpathSync(script) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
}

if (isEntry()) {
  process.exitCode = runHook(process.cwd(), process.argv[2] ?? "origin", readFileSync(0, "utf8"));
}
