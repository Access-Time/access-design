import { execFile } from "node:child_process";
import { mkdir, mkdtemp, realpath, rm, symlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, test } from "vitest";
import { git, gitTestEnv } from "./gitTestEnv.js";

const script = fileURLToPath(new URL("./installGitHooks.mjs", import.meta.url));
// gitTestEnv hides the global config with /dev/null, which is POSIX only.
const posixTest = test.skipIf(process.platform === "win32");
let dir = "";

beforeEach(async () => {
  dir = await realpath(await mkdtemp(join(tmpdir(), "install-git-hooks-")));
});

afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

// The package manager sets npm_command to the command that runs `prepare`.
async function install(cwd: string, npmCommand = "install", extra: Record<string, string> = {}) {
  const env = gitTestEnv({ npm_command: npmCommand, ...extra });
  const { stdout } = await promisify(execFile)(process.execPath, [script], { cwd, env });
  return stdout;
}

async function hooksPath(cwd: string) {
  return git(cwd, ["config", "--get", "core.hooksPath"]).catch(() => null);
}

posixTest("an unset hooks path is set to .githooks, with a line about .git/hooks/ and worktrees", async () => {
  await git(dir, ["init", "-q"]);

  const output = await install(dir);

  expect(await hooksPath(dir)).toBe(".githooks");
  expect(output).toBe(
    "prepare: set core.hooksPath=.githooks for all worktrees of this repository, so hooks in .git/hooks/ no longer run.\n",
  );
});

posixTest.each([
  { name: ".githooks", value: () => ".githooks" },
  { name: ".githooks/", value: () => ".githooks/" },
  { name: "./.githooks", value: () => "./.githooks" },
  { name: "an absolute path to .githooks", value: () => join(dir, ".githooks") },
])("a hooks path of $name already means .githooks, so it stays and nothing prints", async ({ value }) => {
  await git(dir, ["init", "-q"]);
  await git(dir, ["config", "core.hooksPath", value()]);

  const output = await install(dir);

  expect(await hooksPath(dir)).toBe(value());
  expect(output).toBe("");
});

posixTest("a hooks path that is a symlink to .githooks stays, and nothing prints", async () => {
  await git(dir, ["init", "-q"]);
  await mkdir(join(dir, ".githooks"));
  await symlink(".githooks", join(dir, "hooks-link"));
  await git(dir, ["config", "core.hooksPath", "hooks-link"]);

  const output = await install(dir);

  expect(await hooksPath(dir)).toBe("hooks-link");
  expect(output).toBe("");
});

posixTest("a hooks path of ~/ that expands to .githooks stays, and nothing prints", async () => {
  await git(dir, ["init", "-q"]);
  await git(dir, ["config", "core.hooksPath", "~/.githooks"]);

  const output = await install(dir, "install", { HOME: dir });

  expect(await hooksPath(dir)).toBe("~/.githooks");
  expect(output).toBe("");
});

posixTest("another hooks path stays, and one line says the pre-push hook is not active", async () => {
  await git(dir, ["init", "-q"]);
  await git(dir, ["config", "core.hooksPath", ".husky"]);

  const output = await install(dir);

  expect(await hooksPath(dir)).toBe(".husky");
  expect(output).toBe(
    "prepare: kept core.hooksPath=.husky, so .githooks/pre-push is not active. Run `pnpm verify` before you push.\n",
  );
});

posixTest.each(["pack", "publish"])("under `pnpm %s`, nothing is set and nothing prints", async (command) => {
  await git(dir, ["init", "-q"]);

  const output = await install(dir, command);

  expect(await hooksPath(dir)).toBeNull();
  expect(output).toBe("");
});

posixTest("outside a git work tree, nothing is set and nothing prints", async () => {
  expect(await install(dir)).toBe("");
});

posixTest("in a folder below the top of another repository, the hooks path is not set", async () => {
  await git(dir, ["init", "-q"]);
  const nested = join(dir, "vendor", "access-design");
  await mkdir(nested, { recursive: true });

  const output = await install(nested);

  expect(await hooksPath(dir)).toBeNull();
  expect(output).toBe("");
});

posixTest("a GIT_DIR from a parent git process does not set the hooks path in that repository", async () => {
  const other = join(dir, "other");
  const project = join(dir, "project");
  const loose = join(dir, "loose");
  await git(dir, ["init", "-q", "other"]);
  await git(dir, ["init", "-q", "project"]);
  await mkdir(loose);
  const parent = { GIT_DIR: join(other, ".git"), GIT_INDEX_FILE: join(other, ".git", "index") };

  expect(await install(loose, "install", parent)).toBe("");
  expect(await hooksPath(other)).toBeNull();

  await install(project, "install", parent);
  expect(await hooksPath(project)).toBe(".githooks");
  expect(await hooksPath(other)).toBeNull();
});
