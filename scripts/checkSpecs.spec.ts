import { execFile } from "node:child_process";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { afterEach, beforeEach, expect, test } from "vitest";
import { checkSpecs, declaresOnly, formatFailures, readExemptions } from "./checkSpecs.mjs";

let root = "";

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), "check-specs-"));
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
    "apps/studio/src/env.d.ts": "declare const version: string;\n",
  });

  expect(await checkSpecs(root, {})).toEqual([]);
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
});

test("invalid JSON in the exemptions file is reported with the file name", async () => {
  await write({ "scripts/spec-exemptions.json": '{ "apps/cli/src/main.ts": "debt", }' });

  await expect(readExemptions(root)).rejects.toThrow(/^scripts\/spec-exemptions\.json is not valid JSON: /);
});

test("the command runs and fails when Node starts it through a symlink", async () => {
  await write({ "apps/cli/src/add.ts": logic, "scripts/spec-exemptions.json": "{}" });
  const script = fileURLToPath(new URL("./checkSpecs.mjs", import.meta.url));
  const link = join(root, "linked-check-specs.mjs");
  await symlink(script, link);

  const run = promisify(execFile)(process.execPath, [link, root]);

  await expect(run).rejects.toMatchObject({
    code: 1,
    stderr: expect.stringContaining("apps/cli/src/add.ts has no spec. Add apps/cli/src/add.spec.ts."),
  });
});
