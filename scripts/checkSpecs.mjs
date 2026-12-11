import { readdir, readFile } from "node:fs/promises";
import { basename, dirname, join, posix, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseSync } from "vite";

// Check that each logic module has a sibling spec, as CODING_STANDARDS.md "Testing" requires.
// Reviewers still judge whether the tests are useful.

/** @typedef {{ file: string, problem: string }} SpecFailure */

export const exemptionsFile = "scripts/spec-exemptions.json";

/** @type {ReadonlyArray<[group: string, folder: string]>} */
const sourceRoots = [
  ["apps", "src"],
  ["apps", "build"],
  ["packages", "src"],
];

/**
 * Lists the problems that the spec check reports for the repository at `root`.
 * `exemptions` maps a repository-relative path to the reason it has no spec.
 * @param {string} root
 * @param {Readonly<Record<string, string>>} exemptions
 * @returns {Promise<SpecFailure[]>}
 */
export async function checkSpecs(root, exemptions) {
  const files = await listSourceFiles(root);
  const present = new Set(files);
  /** @type {SpecFailure[]} */
  const failures = [];
  for (const file of files) {
    if (file in exemptions || !(await needsSpec(root, file, present))) continue;
    failures.push({ file, problem: `has no spec. Add ${expectedSpec(file)}.` });
  }
  for (const file of Object.keys(exemptions).sort()) {
    if (!present.has(file)) {
      failures.push({ file, problem: `is exempted in ${exemptionsFile} but does not exist. Remove the entry.` });
    } else if (!(await needsSpec(root, file, present))) {
      failures.push({ file, problem: `is exempted in ${exemptionsFile} but no longer needs it. Remove the entry.` });
    }
  }
  return failures;
}

/**
 * Formats the failures as short lines for the terminal.
 * @param {readonly SpecFailure[]} failures
 */
export function formatFailures(failures) {
  const lines = failures.map(({ file, problem }) => `${file} ${problem}`);
  lines.push('Each logic module needs a sibling spec. See CODING_STANDARDS.md "Testing".');
  return lines.join("\n");
}

/**
 * Reads the exemptions file of the repository at `root`.
 * @param {string} root
 * @returns {Promise<Record<string, string>>}
 */
export async function readExemptions(root) {
  const value = JSON.parse(await readFile(join(root, exemptionsFile), "utf8"));
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${exemptionsFile} must be an object that maps each path to a reason.`);
  }
  for (const [file, reason] of Object.entries(value)) {
    if (typeof reason !== "string" || reason === "") throw new Error(`${exemptionsFile}: give ${file} a reason.`);
  }
  return value;
}

/** @param {string} file */
function expectedSpec(file) {
  return file.replace(/\.ts$/, ".spec.ts");
}

/**
 * @param {string} root
 * @param {string} file
 * @param {ReadonlySet<string>} present
 */
async function needsSpec(root, file, present) {
  const name = basename(file);
  if (!name.endsWith(".ts") || name.endsWith(".d.ts") || name.includes(".spec.")) return false;
  // Hooks stay thin. Their decisions are tested in their owning modules.
  if (/^use[A-Z]/.test(name)) return false;
  const spec = expectedSpec(file);
  if (present.has(spec) || present.has(`${spec}x`)) return false;
  return !declaresOnly(file, await readFile(join(root, file), "utf8"));
}

/**
 * Tells whether a module only declares types or re-exports other modules, so it has no logic to test.
 * @param {string} file
 * @param {string} source
 */
export function declaresOnly(file, source) {
  const { program, errors } = parseSync(file, source, { lang: "ts" });
  if (errors.length > 0) return false;
  return program.body.every(isDeclarationOnly);
}

/**
 * @param {import("vite").ESTree.Statement | import("vite").ESTree.Directive | import("vite").ESTree.ModuleDeclaration} statement
 * @returns {boolean}
 */
function isDeclarationOnly(statement) {
  switch (statement.type) {
    case "ImportDeclaration":
    case "ExportAllDeclaration":
    case "TSInterfaceDeclaration":
    case "TSTypeAliasDeclaration":
    case "TSDeclareFunction":
    case "EmptyStatement":
      return true;
    case "ExportNamedDeclaration":
      return statement.declaration === null || isDeclarationOnly(statement.declaration);
    case "VariableDeclaration":
    case "FunctionDeclaration":
    case "ClassDeclaration":
    case "TSModuleDeclaration":
    case "TSEnumDeclaration":
      return statement.declare === true;
    default:
      return false;
  }
}

/** @param {string} root */
async function listSourceFiles(root) {
  /** @type {string[]} */
  const files = [];
  for (const [group, folder] of sourceRoots) {
    for (const project of await listFolders(join(root, group))) {
      const dir = join(root, group, project, folder);
      for (const entry of await readdir(dir, { recursive: true, withFileTypes: true }).catch(ignoreMissing)) {
        if (!entry.isFile() || !/\.tsx?$/.test(entry.name)) continue;
        const file = relative(root, join(entry.parentPath, entry.name)).split(sep).join(posix.sep);
        if (!file.split("/").includes("node_modules")) files.push(file);
      }
    }
  }
  return files.sort();
}

/** @param {string} dir */
async function listFolders(dir) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(ignoreMissing);
  return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
}

/**
 * @param {unknown} error
 * @returns {never[]}
 */
function ignoreMissing(error) {
  if (error instanceof Error && "code" in error && error.code === "ENOENT") return [];
  throw error;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const root = dirname(dirname(fileURLToPath(import.meta.url)));
  const failures = await checkSpecs(root, await readExemptions(root));
  if (failures.length > 0) {
    console.error(formatFailures(failures));
    process.exitCode = 1;
  }
}
