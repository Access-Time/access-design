import { expect, test } from "vitest";
import { withoutLocalGitEnv } from "./gitEnv.mjs";

test("withoutLocalGitEnv leaves out the variables that tie git to one repository, and keeps the rest", () => {
  const env = {
    GIT_DIR: "/other/.git/worktrees/x",
    GIT_WORK_TREE: "/other",
    GIT_INDEX_FILE: "/other/.git/index",
    GIT_COMMON_DIR: "/other/.git",
    GIT_PREFIX: "",
    GIT_CONFIG_PARAMETERS: "'core.bare'='true'",
    GIT_CONFIG_GLOBAL: "/dev/null",
    GIT_EDITOR: "true",
    PATH: process.env.PATH ?? "",
  };

  expect(withoutLocalGitEnv(env)).toEqual({ GIT_CONFIG_GLOBAL: "/dev/null", GIT_EDITOR: "true", PATH: env.PATH });
  expect(env.GIT_DIR).toBe("/other/.git/worktrees/x");
});

test("withoutLocalGitEnv returns an unchanged copy when git cannot start", () => {
  const env = { GIT_DIR: "/other/.git", PATH: "/nonexistent" };
  const original = process.env.PATH;
  process.env.PATH = "/nonexistent";
  try {
    const result = withoutLocalGitEnv(env);
    expect(result).toEqual(env);
    expect(result).not.toBe(env);
  } finally {
    process.env.PATH = original;
  }
});
