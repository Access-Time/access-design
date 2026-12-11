import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, test } from "vitest";
import { checkSpecs, declaresOnly, formatFailures, readExemptions } from "./checkSpecs.mjs";

let root = "";

// Every source root must match a folder and the scan must find a file, so each
// test starts from a repository with one tested module in each source root.
const baseline = {
  "apps/cli/src/base.ts": "export const base = 1;\n",
  "apps/cli/src/base.spec.ts": "",
  "apps/studio/build/base.ts": "export const base = 1;\n",
  "apps/studio/build/base.spec.ts": "",
  "packages/shared/src/base.ts": "export const base = 1;\n",
  "packages/shared/src/base.spec.ts": "",
};

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "check-specs-"));
  await write(baseline);
});

afterEach(async () => {
  await rm(root, { recursive: true, force: true });
});

async function write(files: Record<string, string>) {
  for (const [file, content] of Object.entries(files)) {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), content);
  }
}

const logic = "export function add(a: number, b: number) {\n  return a + b;\n}\n";

test("a logic module without a sibling spec fails with the expected spec path", async () => {
  await write({ "apps/cli/src/math/add.ts": logic, "packages/shared/src/pages.ts": logic });

  const failures = await checkSpecs(root, {});

  expect(failures).toEqual([
    { file: "apps/cli/src/math/add.ts", problem: "has no spec. Add apps/cli/src/math/add.spec.ts." },
    { file: "packages/shared/src/pages.ts", problem: "has no spec. Add packages/shared/src/pages.spec.ts." },
  ]);
  expect(formatFailures(failures)).toContain('See CODING_STANDARDS.md "Testing".');
});

test("a sibling .spec.ts or .spec.tsx satisfies the check, in source and build folders", async () => {
  await write({
    "apps/studio/build/inline.ts": logic,
    "apps/studio/build/inline.spec.ts": "",
    "apps/studio/src/lib/model.ts": logic,
    "apps/studio/src/lib/model.spec.tsx": "",
  });

  expect(await checkSpecs(root, {})).toEqual([]);
});

test("a build module without a sibling spec fails", async () => {
  await write({ "apps/studio/build/assemble.ts": logic });

  expect(await checkSpecs(root, {})).toEqual([
    { file: "apps/studio/build/assemble.ts", problem: "has no spec. Add apps/studio/build/assemble.spec.ts." },
  ]);
});

test("only a name that ends in .spec.ts or .spec.tsx counts as a spec", async () => {
  await write({ "apps/cli/src/spec.ts": logic, "apps/cli/src/fixture.spec.data.ts": logic });

  expect(await checkSpecs(root, {})).toEqual([
    {
      file: "apps/cli/src/fixture.spec.data.ts",
      problem: "has no spec. Add apps/cli/src/fixture.spec.data.spec.ts.",
    },
    { file: "apps/cli/src/spec.ts", problem: "has no spec. Add apps/cli/src/spec.spec.ts." },
  ]);
});

test("a source root that matches no folder fails", async () => {
  await rm(join(root, "apps/studio/build"), { recursive: true });

  await expect(checkSpecs(root, {})).rejects.toThrow("No folder matches apps/*/build");
});

test("a scan that finds no source file fails", async () => {
  for (const file of Object.keys(baseline)) await rm(join(root, file));

  await expect(checkSpecs(root, {})).rejects.toThrow("No .ts or .tsx files found");
});

test("files outside the source roots are not checked", async () => {
  await write({
    "apps/cli/vite.config.ts": logic,
    "tests/workflow.ts": logic,
    "scripts/tool.ts": logic,
    "apps/cli/src/node_modules/dep/index.ts": logic,
  });

  expect(await checkSpecs(root, {})).toEqual([]);
});

test("components, hooks, specs, declaration files, and declaration-only modules pass without a spec", async () => {
  await write({
    "apps/studio/src/components/Panel/Panel.tsx": "export function Panel() { return null; }\n",
    "apps/studio/src/components/Panel/usePanel.ts": logic,
    "apps/studio/src/components/Panel/index.ts": 'export { Panel } from "./Panel.js";\nexport * from "./panel.types.js";\n',
    "apps/studio/src/components/Panel/panel.types.ts": [
      'import type { Page } from "./page.js";',
      "export interface PanelProps { page: Page }",
      "export type PanelSize = number;",
      'export type { Page } from "./page.js";',
      "declare const injected: string;",
      "",
    ].join("\n"),
    // A .d.ts file passes even when it is not declaration-only.
    "apps/studio/src/env.d.ts": logic,
  });

  expect(await checkSpecs(root, {})).toEqual([]);
});

test("a logic module named use without an upper-case letter after it is not a hook and fails", async () => {
  await write({ "apps/cli/src/user.ts": logic, "apps/cli/src/useful.ts": logic });

  expect(await checkSpecs(root, {})).toEqual([
    { file: "apps/cli/src/useful.ts", problem: "has no spec. Add apps/cli/src/useful.spec.ts." },
    { file: "apps/cli/src/user.ts", problem: "has no spec. Add apps/cli/src/user.spec.ts." },
  ]);
});

test("an exempted file passes without a spec", async () => {
  await write({ "apps/cli/src/main.ts": logic });

  expect(await checkSpecs(root, { "apps/cli/src/main.ts": "debt" })).toEqual([]);
});

test("an exemption fails when its file is gone or no longer needs it", async () => {
  await write({
    "apps/cli/src/tested.ts": logic,
    "apps/cli/src/tested.spec.ts": "",
    "apps/cli/src/types.ts": "export type Id = string;\n",
  });

  const failures = await checkSpecs(root, {
    "apps/cli/src/removed.ts": "debt",
    "apps/cli/src/tested.ts": "debt",
    "apps/cli/src/types.ts": "debt",
  });

  expect(failures.map(({ file, problem }) => `${file} ${problem}`)).toEqual([
    "apps/cli/src/removed.ts is exempted in scripts/spec-exemptions.json but does not exist. Remove the entry.",
    "apps/cli/src/tested.ts is exempted in scripts/spec-exemptions.json but no longer needs it. Remove the entry.",
    "apps/cli/src/types.ts is exempted in scripts/spec-exemptions.json but no longer needs it. Remove the entry.",
  ]);
});

test("declaration-only modules are told apart from modules with runtime code", () => {
  expect(declaresOnly("a.ts", "// Types only.\nexport interface A { b: string }\n")).toBe(true);
  expect(declaresOnly("a.ts", 'export * as pages from "./pages.js";\n')).toBe(true);
  expect(declaresOnly("a.ts", "export function f(): void;\n")).toBe(true);
  expect(declaresOnly("a.ts", "export const folder = \"screens\";\n")).toBe(false);
  expect(declaresOnly("a.ts", "export enum Kind { A }\n")).toBe(false);
  expect(declaresOnly("a.ts", 'import { a } from "./a.js";\nexport default a;\n')).toBe(false);
  expect(declaresOnly("a.ts", 'console.log("side effect");\n')).toBe(false);
  expect(declaresOnly("a.ts", "export type = ;\n")).toBe(false);
});

test("the exemptions file must map each path to a reason", async () => {
  await write({ "scripts/spec-exemptions.json": JSON.stringify({ "apps/cli/src/main.ts": "debt" }) });
  expect(await readExemptions(root)).toEqual({ "apps/cli/src/main.ts": "debt" });

  await write({ "scripts/spec-exemptions.json": JSON.stringify(["apps/cli/src/main.ts"]) });
  await expect(readExemptions(root)).rejects.toThrow("must be an object");

  await write({ "scripts/spec-exemptions.json": JSON.stringify({ "apps/cli/src/main.ts": "" }) });
  await expect(readExemptions(root)).rejects.toThrow("give apps/cli/src/main.ts a reason");

  await write({ "scripts/spec-exemptions.json": JSON.stringify({ "apps/cli/src/main.ts": " \t\n" }) });
  await expect(readExemptions(root)).rejects.toThrow("give apps/cli/src/main.ts a reason");
});

test("invalid JSON in the exemptions file is reported with the file name", async () => {
  await write({ "scripts/spec-exemptions.json": '{ "apps/cli/src/main.ts": "debt", }' });

  await expect(readExemptions(root)).rejects.toThrow(/^scripts\/spec-exemptions\.json is not valid JSON: /);
});

const script = fileURLToPath(new URL("./checkSpecs.mjs", import.meta.url));

test("the command passes when every module has a spec", async () => {
  await write({ "scripts/spec-exemptions.json": "{}" });

  await expect(promisify(execFile)(process.execPath, [script, root])).resolves.toMatchObject({ stderr: "" });
});

test("the command runs and fails when Node starts it through a symlink", async () => {
  await write({ "apps/cli/src/add.ts": logic, "scripts/spec-exemptions.json": "{}" });
  const link = join(root, "linked-check-specs.mjs");
  await symlink(script, link);

  const run = promisify(execFile)(process.execPath, [link, root]);

  await expect(run).rejects.toMatchObject({
    code: 1,
    stderr: expect.stringContaining("apps/cli/src/add.ts has no spec. Add apps/cli/src/add.spec.ts."),
  });
});

test.each<{ name: string; files: Record<string, string>; message: string }>([
  { name: "a missing exemptions file", files: {}, message: "ENOENT" },
  {
    name: "invalid JSON",
    files: { "scripts/spec-exemptions.json": "{" },
    message: "check:specs: scripts/spec-exemptions.json is not valid JSON: ",
  },
])("the command prints only the message for $name and exits with 1", async ({ files, message }) => {
  await write(files);

  const run = promisify(execFile)(process.execPath, [script, root]);

  await expect(run).rejects.toMatchObject({
    code: 1,
    stderr: expect.stringMatching(/^check:specs: [^\n]+\n$/),
  });
  await expect(run).rejects.toMatchObject({ stderr: expect.stringContaining(message) });
});
