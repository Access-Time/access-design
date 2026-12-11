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
