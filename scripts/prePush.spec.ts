import { execFile } from "node:child_process";
import { chmod, cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { git, gitTestEnv } from "./gitTestEnv.js";
import { isDocsOnly, isShippedOrTested, parsePushedRefs, readPackageFiles } from "./prePush.mjs";

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const packageFiles = ["dist", "media", "skills"];

describe("which files a docs-only push may change", () => {
  test.each([
    ["CONTRIBUTING.md", false],
    ["docs/guide.md", false],
    ["README.md", true],
    ["skills/access-design/SKILL.md", true],
    ["media/notes.md", true],
    ["dist/cli/notes.md", true],
    ["distant/notes.md", false],
    ["apps/cli/README.md", false],
  ])("%s is shipped or tested: %s", (file, expected) => {
    expect(isShippedOrTested(file, packageFiles)).toBe(expected);
  });

  test("a files entry with ./ or a trailing slash still includes its folder", () => {
    expect(isShippedOrTested("docs/guide.md", ["./docs/"])).toBe(true);
  });

  test("a glob entry, or a missing files field, counts as including every path", () => {
    expect(isShippedOrTested("docs/guide.md", ["*.md"])).toBe(true);
    expect(isShippedOrTested("docs/guide.md", null)).toBe(true);
  });

  test("only Markdown files that are not shipped or tested make a docs-only change", () => {
    expect(isDocsOnly(["CONTRIBUTING.md", "docs/guide.md"], packageFiles)).toBe(true);
    expect(isDocsOnly(["CONTRIBUTING.md", "README.md"], packageFiles)).toBe(false);
    expect(isDocsOnly(["CONTRIBUTING.md", "src/app.ts"], packageFiles)).toBe(false);
  });
});

test("parsePushedRefs reads one ref per line and ignores blank lines", () => {
  expect(parsePushedRefs("refs/heads/a 111 refs/heads/b 000\n\n")).toEqual([
    { localRef: "refs/heads/a", localSha: "111", remoteRef: "refs/heads/b", remoteSha: "000" },
  ]);
});

test("readPackageFiles reads the files field, and returns null without one", async () => {
  const dir = await mkdtemp(join(tmpdir(), "pre-push-package-"));
  try {
    expect(readPackageFiles(dir)).toBeNull();
    await writeFile(join(dir, "package.json"), JSON.stringify({ files: ["dist", "docs"] }));
    expect(readPackageFiles(dir)).toEqual(["dist", "docs"]);
    await writeFile(join(dir, "package.json"), JSON.stringify({ name: "x" }));
    expect(readPackageFiles(dir)).toBeNull();
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

// The hook tests push from a real clone to a bare remote. A stub `pnpm` on PATH
// records each call and exits with PNPM_EXIT, so `pnpm verify` is fast.

let template = "";
let root = "";
let work = "";

beforeAll(async () => {
  template = await realpath(await mkdtemp(join(tmpdir(), "pre-push-template-")));
  const seed = join(template, "work");
  await git(template, ["init", "-q", "--bare", "-b", "main", "remote.git"]);
  await git(template, ["init", "-q", "-b", "main", "work"]);
  await cp(join(repoRoot, ".githooks", "pre-push"), join(seed, ".githooks", "pre-push"));
  await cp(join(repoRoot, "scripts", "prePush.mjs"), join(seed, "scripts", "prePush.mjs"));
  await writeFile(join(seed, "package.json"), `${JSON.stringify({ files: packageFiles })}\n`);
  await writeFile(join(seed, "src.ts"), "export const a = 1;\n");
  await writeFile(join(seed, "notes.md"), "# Notes\n");

  const bin = join(template, "bin");
  await mkdir(bin);
  await writeFile(join(bin, "pnpm"), '#!/bin/sh\necho "$*" >> "$PNPM_LOG"\nexit "${PNPM_EXIT:-0}"\n');
  await chmod(join(bin, "pnpm"), 0o755);

  await git(seed, ["add", "-A"]);
  await git(seed, ["commit", "-q", "-m", "seed"]);
  // A relative URL keeps each copy of the template pushing to its own remote.
  await git(seed, ["remote", "add", "origin", "../remote.git"]);
  await git(seed, ["config", "core.hooksPath", ".githooks"]);
  await git(seed, ["push", "-q", "--no-verify", "-u", "origin", "main"]);
});

afterAll(async () => {
  await rm(template, { recursive: true, force: true });
});

beforeEach(async () => {
  root = await realpath(await mkdtemp(join(tmpdir(), "pre-push-")));
  await cp(template, root, { recursive: true });
  work = join(root, "work");
  return () => rm(root, { recursive: true, force: true });
});

async function commit(files: Record<string, string>) {
  for (const [file, content] of Object.entries(files)) {
    await mkdir(dirname(join(work, file)), { recursive: true });
    await writeFile(join(work, file), content);
  }
  await git(work, ["add", "-A"]);
  await git(work, ["commit", "-q", "-m", "change"]);
}

async function push(args: string[], pnpmExit = 0) {
  const log = join(root, "pnpm.log");
  await writeFile(log, "");
  const env = gitTestEnv({
    PATH: `${join(root, "bin")}${delimiter}${process.env.PATH ?? ""}`,
    PNPM_LOG: log,
    PNPM_EXIT: String(pnpmExit),
  });
  let code = 0;
  let stderr = "";
  try {
    ({ stderr } = await promisify(execFile)("git", ["push", ...args], { cwd: work, env }));
  } catch (error) {
    const failure = error as { code: number; stderr: string };
    code = failure.code;
    stderr = failure.stderr;
  }
  return { code, stderr, pnpm: await readFile(log, "utf8") };
}

async function remoteSha(ref: string) {
  return git(join(root, "remote.git"), ["rev-parse", "--verify", "-q", ref]).catch(() => null);
}

const code = { "src.ts": "export const a = 2;\n" };
const skipLine = "pre-push: only Markdown files that are not shipped or tested changed";

test("a new branch with a code change runs verify against the merge base with main", async () => {
  await git(work, ["switch", "-q", "-c", "feature"]);
  await commit(code);

  const result = await push(["origin", "feature"]);

  expect(result).toMatchObject({ code: 0, pnpm: "verify\n" });
  expect(result.stderr).not.toContain("warning");
  expect(await remoteSha("feature")).toBe(await git(work, ["rev-parse", "HEAD"]));
});

test("an existing branch with a code change runs verify", async () => {
  await commit(code);

  expect(await push(["origin", "main"])).toMatchObject({ code: 0, pnpm: "verify\n" });
});

test.each([
  { name: "a new branch", branch: "docs" },
  { name: "an existing branch", branch: "main" },
])("$name with only unshipped Markdown changes skips verify", async ({ branch }) => {
  if (branch !== "main") await git(work, ["switch", "-q", "-c", branch]);
  await commit({ "notes.md": "# Notes\n\nMore.\n", "docs/guide.md": "# Guide\n" });

  const result = await push(["origin", branch]);

  expect(result).toMatchObject({ code: 0, pnpm: "" });
  expect(result.stderr).toContain(skipLine);
});

test.each(["README.md", "skills/access-design/SKILL.md", "media/notes.md"])(
  "a change to %s, which is shipped or tested, runs verify",
  async (file) => {
    await commit({ [file]: "# Changed\n" });

    const result = await push(["origin", "main"]);

    expect(result).toMatchObject({ code: 0, pnpm: "verify\n" });
    expect(result.stderr).not.toContain(skipLine);
  },
);

test("the hook reads the files field at push time", async () => {
  await commit({ "package.json": `${JSON.stringify({ files: [...packageFiles, "docs"] })}\n` });
  await push(["--no-verify", "origin", "main"]);
  await commit({ "docs/guide.md": "# Guide\n" });

  expect(await push(["origin", "main"])).toMatchObject({ code: 0, pnpm: "verify\n" });
});

test("a rename from code to Markdown runs verify", async () => {
  await git(work, ["mv", "src.ts", "src.md"]);
  await git(work, ["commit", "-q", "-m", "rename"]);

  expect(await push(["origin", "main"])).toMatchObject({ code: 0, pnpm: "verify\n" });
});

test("a delete runs no checks", async () => {
  await git(work, ["switch", "-q", "-c", "feature"]);
  await commit(code);
  await push(["--no-verify", "origin", "feature"]);

  const result = await push(["origin", "--delete", "feature"]);

  expect(result).toMatchObject({ code: 0, pnpm: "" });
  expect(await remoteSha("feature")).toBeNull();
});

test("a tag-only push runs no checks", async () => {
  await commit(code);
  await git(work, ["tag", "v1"]);

  expect(await push(["origin", "v1"])).toMatchObject({ code: 0, pnpm: "" });
  expect(await remoteSha("refs/tags/v1")).not.toBeNull();
});

test("a tag pushed to a branch runs verify", async () => {
  await commit(code);
  await git(work, ["tag", "v1"]);

  expect(await push(["origin", "v1:refs/heads/from-tag"])).toMatchObject({ code: 0, pnpm: "verify\n" });
});

test("a code branch that is not checked out stops the push without verify", async () => {
  await git(work, ["switch", "-q", "-c", "other"]);
  await commit(code);
  await git(work, ["switch", "-q", "main"]);

  const result = await push(["origin", "other"]);

  expect(result).toMatchObject({ code: 1, pnpm: "" });
  expect(result.stderr).toContain("pre-push: refs/heads/other is not checked out");
  expect(result.stderr).toContain("In an emergency, push with `git push --no-verify`.");
  expect(await remoteSha("other")).toBeNull();
});

test("a failing verify stops the push", async () => {
  const before = await remoteSha("main");
  await commit(code);

  const result = await push(["origin", "main"], 1);

  expect(result).toMatchObject({ code: 1, pnpm: "verify\n" });
  expect(result.stderr).toContain(
    "pre-push: pnpm verify failed, so the push stopped. In an emergency, use `git push --no-verify`.",
  );
  expect(await remoteSha("main")).toBe(before);
});

test.each([
  { name: "an uncommitted tracked change", file: "src.ts" },
  { name: "an untracked file", file: "new.ts" },
])("$name prints the dirty-tree warning, then verify runs", async ({ file }) => {
  await commit(code);
  await writeFile(join(work, file), "export const dirty = true;\n");

  const result = await push(["origin", "main"]);

  expect(result).toMatchObject({ code: 0, pnpm: "verify\n" });
  expect(result.stderr).toContain(
    "pre-push: warning: the working tree has uncommitted changes or untracked files, and verify tests the working tree.",
  );
});

test("a new branch uses the remote name that git passes, not origin", async () => {
  await git(work, ["remote", "rename", "origin", "upstream"]);
  await git(work, ["switch", "-q", "-c", "docs"]);
  await commit({ "notes.md": "# Notes\n\nMore.\n" });

  const result = await push(["upstream", "docs"]);

  expect(result).toMatchObject({ code: 0, pnpm: "" });
  expect(result.stderr).toContain(skipLine);
});

test("a new branch falls back to verify when it has no merge base to compare with", async () => {
  await git(work, ["switch", "-q", "-c", "docs"]);
  await commit({ "notes.md": "# Notes\n\nMore.\n" });

  // A push to a URL has no remote-tracking main branch.
  expect(await push(["../remote.git", "docs"])).toMatchObject({ code: 0, pnpm: "verify\n" });
});
