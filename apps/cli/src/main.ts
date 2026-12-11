#!/usr/bin/env node
import { realpath } from "node:fs/promises";
import { extname } from "node:path";
import { fileURLToPath } from "node:url";
import { CommanderError } from "commander";
import { createProgram } from "./commands/createProgram.js";
import { reportCommandError, errorMessage } from "./commands/commandErrors.js";
import { buildCommand } from "./commands/buildCommand.js";
import { exportCommand } from "./commands/exportCommand.js";
import { serveCommand } from "./commands/serveCommand.js";
import { validateCommand } from "./commands/validateCommand.js";

const studioDir = fileURLToPath(new URL("../studio/", import.meta.url));

/** Runs the CLI with the arguments after the script name. Returns the exit code. */
export async function run(argv: readonly string[]): Promise<number> {
  let exitCode = 0;
  const program = createProgram({
    serve: async (options) => {
      exitCode = await serveCommand({ ...options, studioDir });
    },
    validate: async (designDir) => {
      exitCode = await validateCommand(designDir);
    },
    build: async (designDir) => {
      exitCode = await buildCommand({ designDir, studioDir });
    },
    export: async (options) => {
      exitCode = await exportCommand({ ...options, studioDir });
    },
  }, argv);

  try {
    await program.parseAsync(argv, { from: "user" });
    return exitCode;
  } catch (error) {
    return error instanceof CommanderError ? error.exitCode : reportCommandError(errorMessage(error));
  }
}

/**
 * Tells whether Node started this file. The bin can be a symlink, and Node
 * resolves symlinks in `import.meta.url` but not in `process.argv[1]`, so
 * compare the real paths.
 */
async function isEntry(): Promise<boolean> {
  const script = process.argv[1];
  if (!script) return false;
  const self = await realpath(fileURLToPath(import.meta.url));
  // Node also starts a file named without its extension.
  for (const file of [script, `${script}${extname(self)}`]) {
    if ((await realpath(file).catch(() => undefined)) === self) return true;
  }
  return false;
}

if (await isEntry()) process.exitCode = await run(process.argv.slice(2));
