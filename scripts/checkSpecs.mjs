import { readdir, readFile, realpath } from "node:fs/promises";
import { basename, dirname, extname, join, posix, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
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
  const text = await readFile(join(root, exemptionsFile), "utf8");
  /** @type {unknown} */
  let value;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new Error(`${exemptionsFile} is not valid JSON: ${error instanceof Error ? error.message : String(error)}`);
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${exemptionsFile} must be an object that maps each path to a reason.`);
  }
  for (const [file, reason] of Object.entries(value)) {
    if (typeof reason !== "string" || reason.trim() === "") throw new Error(`${exemptionsFile}: give ${file} a reason.`);
  }
  return /** @type {Record<string, string>} */ (value);
}

/** @param {string} name */
function isSpec(name) {
  return /\.spec\.tsx?$/.test(name);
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
  if (!name.endsWith(".ts") || name.endsWith(".d.ts") || isSpec(name)) return false;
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

/**
 * Lists the TypeScript files in the source roots. Fails when a source root matches no folder,
 * or when no file is found, so a moved folder or a wrong root cannot pass the check unnoticed.
 * @param {string} root
 */
async function listSourceFiles(root) {
  /** @type {string[]} */
  const files = [];
  for (const [group, folder] of sourceRoots) {
    let found = false;
    for (const project of await listFolders(join(root, group))) {
      const dir = join(root, group, project, folder);
      const entries = await readdir(dir, { recursive: true, withFileTypes: true }).catch(missingAs(undefined));
      if (entries === undefined) continue;
      found = true;
      for (const entry of entries) {
        if (!entry.isFile() || !/\.tsx?$/.test(entry.name)) continue;
        const file = relative(root, join(entry.parentPath, entry.name)).split(sep).join(posix.sep);
        if (!file.split("/").includes("node_modules")) files.push(file);
      }
    }
    if (!found) throw new Error(`No folder matches ${group}/*/${folder} in ${root}. Check the folder or sourceRoots in scripts/checkSpecs.mjs.`);
  }
  if (files.length === 0) throw new Error(`No .ts or .tsx files found in the source roots of ${root}.`);
  return files.sort();
}

/** @param {string} dir */
async function listFolders(dir) {
  const entries = await readdir(dir, { withFileTypes: true }).catch(missingAs([]));
  return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name);
}

/**
 * Returns an error handler that gives `value` for a missing path and throws other errors.
 * @template T
 * @param {T} value
 * @returns {(error: unknown) => T}
 */
function missingAs(value) {
  return (error) => {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return value;
    throw error;
  };
}

/**
 * Tells whether Node started this file. Node resolves symlinks in `import.meta.url`
 * but not in `process.argv[1]`, and a drive letter can differ in case, so compare
 * the real paths.
 */
async function isEntry() {
  const script = process.argv[1];
  if (!script) return false;
  const self = await realpath(fileURLToPath(import.meta.url));
  // Node also starts a file named without its extension.
  for (const file of [script, `${script}${extname(self)}`]) {
    if ((await realpath(file).catch(() => undefined)) === self) return true;
  }
  return false;
}

// Checks the repository that holds this script, or the folder given as the first argument.
// An unexpected error prints only its message, because a stack trace hides it.
if (await isEntry()) {
  const root = process.argv[2] ? resolve(process.argv[2]) : dirname(dirname(fileURLToPath(import.meta.url)));
  try {
    const failures = await checkSpecs(root, await readExemptions(root));
    if (failures.length > 0) {
      console.error(formatFailures(failures));
      process.exitCode = 1;
    }
  } catch (error) {
    console.error(`check:specs: ${error instanceof Error ? error.message : String(error)}`);
    process.exitCode = 1;
  }
}
