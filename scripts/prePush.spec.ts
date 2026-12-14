import { execFile } from "node:child_process";
import { chmod, cp, mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterAll, beforeAll, beforeEach, describe, expect, test } from "vitest";
import { git, gitTestEnv, useGitTestEnvInProcess } from "./gitTestEnv.js";
import { isDocsOnly, isShippedOrTested, parsePushedRefs, planPush, readPackageFiles } from "./prePush.mjs";

const repoRoot = dirname(dirname(fileURLToPath(import.meta.url)));
const packageFiles = ["dist", "media", "skills"];
const zero = "0".repeat(40);

describe("which files a docs-only push may change", () => {
  test.each([
    ["CONTRIBUTING.md", false],
    ["docs/guide.md", false],
    ["README.md", true],
    ["skills/access-design/SKILL.md", true],
    ["tests/fixtures/visual-reference/README.md", true],
    ["tests/notes.md", true],
    ["testsuite/notes.md", false],
    ["media/notes.md", true],
    ["dist/cli/notes.md", true],
    ["distant/notes.md", false],
    ["apps/cli/README.md", false],
  ])("%s is shipped or tested: %s", (file, expected) => {
    expect(isShippedOrTested(file, packageFiles)).toBe(expected);
  });

  test("skills/ and tests/ count without a files entry for them", () => {
    expect(isShippedOrTested("skills/x.md", ["dist"])).toBe(true);
    expect(isShippedOrTested("tests/x.md", ["dist"])).toBe(true);
  });

  test("a files entry with ./, a leading slash, or a trailing slash still includes its folder", () => {
    expect(isShippedOrTested("docs/guide.md", ["./docs/"])).toBe(true);
    expect(isShippedOrTested("docs/guide.md", ["/docs"])).toBe(true);
  });

  test("a glob entry, or a missing files field, counts as including every path", () => {
    expect(isShippedOrTested("docs/guide.md", ["*.md"])).toBe(true);
    expect(isShippedOrTested("docs/guide.md", null)).toBe(true);
  });

  test("a files entry that names a file includes that file only", () => {
    expect(isShippedOrTested("CHANGELOG.md", ["CHANGELOG.md"])).toBe(true);
    expect(isShippedOrTested("CHANGELOG.md.bak", ["CHANGELOG.md"])).toBe(false);
  });

  test.each(["", ".", "./"])("a files entry of %j includes every path", (entry) => {
    expect(isShippedOrTested("docs/guide.md", [entry])).toBe(true);
  });

  // pnpm packs these root files even when files does not name them.
  test.each([
    ["README.md", true],
    ["readme.markdown", true],
    ["Readme", true],
    ["LICENSE", true],
    ["LICENSE.md", true],
    ["licence.md", true],
    ["COPYING.md", true],
    ["README-old.md", false],
    ["LICENSES.md", false],
    ["docs/README.md", false],
    ["docs/LICENSE.md", false],
  ])("the root file rule: %s is shipped: %s", (file, expected) => {
    expect(isShippedOrTested(file, ["dist"])).toBe(expected);
  });

  test("only Markdown files that are not shipped or tested make a docs-only change", () => {
    expect(isDocsOnly(["CONTRIBUTING.md", "docs/guide.md"], packageFiles)).toBe(true);
    expect(isDocsOnly(["CONTRIBUTING.md", "README.md"], packageFiles)).toBe(false);
    expect(isDocsOnly(["CONTRIBUTING.md", "LICENSE.md"], packageFiles)).toBe(false);
    expect(isDocsOnly(["CONTRIBUTING.md", "src/app.ts"], packageFiles)).toBe(false);
  });

  test.each(["a.md.ts", "notes.mdx", "notes.md/x.ts"])("%s is not Markdown, so it is not a docs-only change", (file) => {
    expect(isDocsOnly([file], packageFiles)).toBe(false);
  });
});

test("parsePushedRefs reads one ref per line and ignores blank lines", () => {
  expect(parsePushedRefs("refs/heads/a 111 refs/heads/b 000\n\n")).toEqual([
    { localRef: "refs/heads/a", localSha: "111", remoteRef: "refs/heads/b", remoteSha: "000" },
  ]);
});

// These specs run git and a POSIX sh hook in temporary repositories. gitTestEnv
// also hides the global git config with /dev/null.
describe.skipIf(process.platform === "win32")("in a git repository", () => {
  // planPush and readPackageFiles run git in this process. Under the pre-push
  // hook in a linked worktree, GIT_DIR would point them at that worktree.
  let restoreGitEnv = () => {};
  beforeAll(() => {
    restoreGitEnv = useGitTestEnvInProcess();
  });
  afterAll(() => {
    restoreGitEnv();
  });

  test("readPackageFiles reads the files field of a commit, and returns null without one", async () => {
    const dir = await realpath(await mkdtemp(join(tmpdir(), "pre-push-package-")));
    try {
      await git(dir, ["init", "-q"]);
      await writeFile(join(dir, "a.txt"), "a\n");
      await git(dir, ["add", "-A"]);
      await git(dir, ["commit", "-q", "-m", "no package.json"]);
      expect(readPackageFiles(dir, "HEAD")).toBeNull();

      await writeFile(join(dir, "package.json"), JSON.stringify({ files: ["dist", "docs"] }));
      await git(dir, ["add", "-A"]);
      await git(dir, ["commit", "-q", "-m", "files"]);
      const withFiles = await git(dir, ["rev-parse", "HEAD"]);

      await writeFile(join(dir, "package.json"), JSON.stringify({ name: "x" }));
      await git(dir, ["add", "-A"]);
      await git(dir, ["commit", "-q", "-m", "no files"]);
      expect(readPackageFiles(dir, "HEAD")).toBeNull();
      expect(readPackageFiles(dir, withFiles)).toEqual(["dist", "docs"]);
      expect(readPackageFiles(dir, "f".repeat(40))).toBeNull();

      await writeFile(join(dir, "package.json"), "{ not json");
      await git(dir, ["add", "-A"]);
      await git(dir, ["commit", "-q", "-m", "invalid JSON"]);
      expect(readPackageFiles(dir, "HEAD")).toBeNull();

      await writeFile(join(dir, "package.json"), JSON.stringify({ files: ["dist", 1] }));
      await git(dir, ["add", "-A"]);
      await git(dir, ["commit", "-q", "-m", "files with a number"]);
      expect(readPackageFiles(dir, "HEAD")).toBeNull();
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
    await cp(join(repoRoot, "scripts", "gitEnv.mjs"), join(seed, "scripts", "gitEnv.mjs"));
    await writeFile(join(seed, "package.json"), `${JSON.stringify({ files: packageFiles })}\n`);
    await writeFile(join(seed, "src.ts"), "export const a = 1;\n");
    await writeFile(join(seed, "notes.md"), "# Notes\n");

    const bin = join(template, "bin");
    await mkdir(bin);
    // The stub also records any GIT_DIR or GIT_INDEX_FILE that it gets, and can
    // kill itself with a signal.
    await writeFile(
      join(bin, "pnpm"),
      [
        "#!/bin/sh",
        'echo "$*" >> "$PNPM_LOG"',
        'if [ -n "${GIT_DIR+set}" ]; then echo "GIT_DIR=$GIT_DIR" >> "$PNPM_LOG"; fi',
        'if [ -n "${GIT_INDEX_FILE+set}" ]; then echo "GIT_INDEX_FILE=$GIT_INDEX_FILE" >> "$PNPM_LOG"; fi',
        'if [ "$PNPM_EXIT" = kill ]; then kill -9 $$; fi',
        'exit "${PNPM_EXIT:-0}"',
        "",
      ].join("\n"),
    );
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

  async function commit(files: Record<string, string>, cwd = work) {
    for (const [file, content] of Object.entries(files)) {
      await mkdir(dirname(join(cwd, file)), { recursive: true });
      await writeFile(join(cwd, file), content);
    }
    await git(cwd, ["add", "-A"]);
    await git(cwd, ["commit", "-q", "-m", "change"]);
  }

  async function push(args: string[], pnpmExit: number | "kill" = 0, cwd = work) {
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
      ({ stderr } = await promisify(execFile)("git", ["push", ...args], { cwd, env }));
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

  async function sha(rev: string) {
    return git(work, ["rev-parse", rev]);
  }

  const code = { "src.ts": "export const a = 2;\n" };
  const docs = { "notes.md": "# Notes\n\nMore.\n" };
  const skipLine = "pre-push: only Markdown files that are not shipped or tested changed";

  test("a new branch with a code change runs verify against the merge base with main", async () => {
    await git(work, ["switch", "-q", "-c", "feature"]);
    await commit(code);

    const result = await push(["origin", "feature"]);

    expect(result).toMatchObject({ code: 0, pnpm: "verify\n" });
    expect(result.stderr).not.toContain("warning");
    expect(await remoteSha("feature")).toBe(await sha("HEAD"));
  });

  test("an existing branch with a code change runs verify", async () => {
    await commit(code);

    expect(await push(["origin", "main"])).toMatchObject({ code: 0, pnpm: "verify\n" });
  });

  test("a new branch at the base commit, with no changes, runs no checks", async () => {
    await git(work, ["switch", "-q", "-c", "empty"]);

    const result = await push(["origin", "empty"]);

    expect(result).toMatchObject({ code: 0, pnpm: "" });
    expect(result.stderr).not.toContain(skipLine);
    expect(await remoteSha("empty")).toBe(await sha("HEAD"));
  });

  test.each([
    { name: "a new branch", branch: "docs" },
    { name: "an existing branch", branch: "main" },
  ])("$name with only unshipped Markdown changes skips verify", async ({ branch }) => {
    if (branch !== "main") await git(work, ["switch", "-q", "-c", branch]);
    await commit({ ...docs, "docs/guide.md": "# Guide\n" });

    const result = await push(["origin", branch]);

    expect(result).toMatchObject({ code: 0, pnpm: "" });
    expect(result.stderr).toContain(skipLine);
  });

  test.each([
    "README.md",
    "skills/access-design/SKILL.md",
    "media/notes.md",
    "tests/fixtures/visual-reference/README.md",
  ])("a change to %s, which is shipped or tested, runs verify", async (file) => {
    await commit({ [file]: "# Changed\n" });

    const result = await push(["origin", "main"]);

    expect(result).toMatchObject({ code: 0, pnpm: "verify\n" });
    expect(result.stderr).not.toContain(skipLine);
  });

  test("the hook reads the files field from the pushed commit, not from the working tree", async () => {
    await commit({ "package.json": `${JSON.stringify({ files: [...packageFiles, "docs"] })}\n` });
    await push(["--no-verify", "origin", "main"]);
    await mkdir(join(work, "docs"));
    await writeFile(join(work, "docs", "guide.md"), "# Guide\n");
    await git(work, ["add", "docs/guide.md"]);
    await git(work, ["commit", "-q", "-m", "guide"]);
    // The working tree no longer ships docs/, but the pushed commit does.
    await writeFile(join(work, "package.json"), `${JSON.stringify({ files: packageFiles })}\n`);

    const result = await push(["origin", "main"]);

    expect(result).toMatchObject({ code: 0, pnpm: "verify\n" });
    expect(result.stderr).not.toContain(skipLine);
  });

  test("a rename from code to Markdown runs verify", async () => {
    await git(work, ["mv", "src.ts", "src.md"]);
    await git(work, ["commit", "-q", "-m", "rename"]);

    expect(await push(["origin", "main"])).toMatchObject({ code: 0, pnpm: "verify\n" });
  });

  test.each([
    { name: "the docs branch first", order: ["docs", "code"] },
    { name: "the code branch first", order: ["code", "docs"] },
  ])("one push of a docs branch and a code branch, with $name, runs verify", async ({ order }) => {
    await git(work, ["switch", "-q", "-c", "docs"]);
    await commit(docs);
    await git(work, ["switch", "-q", "-c", "code", "main"]);
    await commit(code);

    const result = await push(["origin", ...order]);

    expect(result).toMatchObject({ code: 0, pnpm: "verify\n" });
    expect(await remoteSha("docs")).toBe(await sha("docs"));
    expect(await remoteSha("code")).toBe(await sha("code"));
  });

  test.each([
    { name: "the docs branch first", order: ["docs", "code"] },
    { name: "the code branch first", order: ["code", "docs"] },
  ])("planPush plans verify for a docs branch and a code branch, with $name", async ({ order }) => {
    await git(work, ["switch", "-q", "-c", "docs"]);
    await commit(docs);
    await git(work, ["switch", "-q", "-c", "code", "main"]);
    await commit(code);
    const refs = await Promise.all(
      order.map(async (branch) => ({
        localRef: `refs/heads/${branch}`,
        localSha: await sha(branch),
        remoteRef: `refs/heads/${branch}`,
        remoteSha: zero,
      })),
    );

    expect(planPush({ cwd: work, remote: "origin", refs, head: await sha("HEAD") })).toEqual({ action: "verify" });
  });

  test("a force push over a remote commit that this clone does not have runs verify", async () => {
    const other = join(root, "other");
    await git(root, ["clone", "-q", "remote.git", "other"]);
    await commit(code, other);
    await git(other, ["push", "-q", "--no-verify", "origin", "main"]);
    await commit(docs);

    const result = await push(["--force", "origin", "main"]);

    expect(result).toMatchObject({ code: 0, pnpm: "verify\n" });
    expect(result.stderr).not.toContain(skipLine);
    expect(await remoteSha("main")).toBe(await sha("HEAD"));
  });

  test("when the diff fails, a ref that is not HEAD still stops the push", async () => {
    await git(work, ["switch", "-q", "-c", "docs"]);
    await commit(docs);
    const docsSha = await sha("HEAD");
    await git(work, ["switch", "-q", "main"]);
    // This clone does not have the remote commit, so the diff fails.
    const refs = [{ localRef: "refs/heads/docs", localSha: docsSha, remoteRef: "refs/heads/docs", remoteSha: "f".repeat(40) }];

    expect(planPush({ cwd: work, remote: "origin", refs, head: await sha("HEAD") })).toEqual({
      action: "not-checked-out",
      ref: "refs/heads/docs",
    });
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

  test("a notes push, which is not a branch, runs no checks", async () => {
    await git(work, ["notes", "add", "-m", "A note.", "HEAD"]);

    const result = await push(["origin", "refs/notes/commits"]);

    expect(result).toMatchObject({ code: 0, pnpm: "" });
    expect(await remoteSha("refs/notes/commits")).toBe(await sha("refs/notes/commits"));
  });

  test("a tag pushed to a branch runs verify", async () => {
    await commit(code);
    await git(work, ["tag", "v1"]);

    expect(await push(["origin", "v1:refs/heads/from-tag"])).toMatchObject({ code: 0, pnpm: "verify\n" });
  });

  // The push sends the tag object. The hook runs verify for the commit that the
  // tag names. Then the remote refuses a tag object on a branch.
  test("an annotated tag of HEAD pushed to a branch runs verify", async () => {
    await commit(code);
    await git(work, ["tag", "-a", "-m", "Version 1.", "v1"]);

    const result = await push(["origin", "v1:refs/heads/from-tag"]);

    expect(result.pnpm).toBe("verify\n");
    expect(result.stderr).not.toContain("is not checked out");
  });

  test("an annotated tag of another commit pushed to a branch stops the push", async () => {
    await commit(code);
    await git(work, ["tag", "-a", "-m", "Version 1.", "v1"]);
    await commit({ "src.ts": "export const a = 3;\n" });

    const result = await push(["origin", "v1:refs/heads/from-tag"]);

    expect(result).toMatchObject({ code: 1, pnpm: "" });
    expect(result.stderr).toContain("pre-push: refs/tags/v1 is not checked out");
  });

  test("a push from a linked worktree runs verify without the worktree's GIT_DIR", async () => {
    const linked = join(root, "linked");
    await git(work, ["worktree", "add", "-q", "-b", "feature", linked]);
    await commit(code, linked);

    const result = await push(["origin", "feature"], 0, linked);

    expect(result).toMatchObject({ code: 0, pnpm: "verify\n" });
    expect(await remoteSha("feature")).toBe(await git(linked, ["rev-parse", "HEAD"]));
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

  test("a branch that is not checked out, pushed to a URL with no merge base, stops the push", async () => {
    await git(work, ["switch", "-q", "-c", "other"]);
    await commit(code);
    await git(work, ["switch", "-q", "main"]);

    const result = await push(["../remote.git", "other"]);

    expect(result).toMatchObject({ code: 1, pnpm: "" });
    expect(result.stderr).toContain("pre-push: refs/heads/other is not checked out");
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

  test("a verify that a signal stops, with no exit status, stops the push", async () => {
    const before = await remoteSha("main");
    await commit(code);

    const result = await push(["origin", "main"], "kill");

    expect(result).toMatchObject({ code: 1, pnpm: "verify\n" });
    expect(result.stderr).toContain("pre-push: pnpm verify failed, so the push stopped.");
    expect(await remoteSha("main")).toBe(before);
  });

  test("when pnpm cannot start, the hook says so and stops the push", async () => {
    const before = await remoteSha("main");
    await commit(code);
    const line = `refs/heads/main ${await sha("HEAD")} refs/heads/main ${before}\n`;
    // PATH holds git, and no pnpm.
    const env = gitTestEnv({ PATH: await git(work, ["--exec-path"]) });

    const hook = promisify(execFile)(process.execPath, ["scripts/prePush.mjs", "origin"], { cwd: work, env });
    hook.child.stdin?.end(line);
    const failure = (await hook.then(
      () => null,
      (error: unknown) => error,
    )) as { code: number; stderr: string } | null;

    expect(failure?.code).toBe(1);
    expect(failure?.stderr).toContain("pre-push: running pnpm verify");
    expect(failure?.stderr).toMatch(/^pre-push: could not start pnpm: .*ENOENT/m);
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
    await commit(docs);

    const result = await push(["upstream", "docs"]);

    expect(result).toMatchObject({ code: 0, pnpm: "" });
    expect(result.stderr).toContain(skipLine);
  });

  test("a new branch falls back to verify when it has no merge base to compare with", async () => {
    await git(work, ["switch", "-q", "-c", "docs"]);
    await commit(docs);

    // A push to a URL has no remote-tracking main branch.
    expect(await push(["../remote.git", "docs"])).toMatchObject({ code: 0, pnpm: "verify\n" });
  });
});
