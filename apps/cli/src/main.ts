#!/usr/bin/env node
import { fileURLToPath } from "node:url";
import { CommanderError } from "commander";
import { createProgram } from "./commands/createProgram.js";
import { reportCommandError, errorMessage } from "./commands/commandErrors.js";
import { buildCommand } from "./commands/buildCommand.js";
import { exportCommand } from "./commands/exportCommand.js";
import { shareCommand } from "./commands/shareCommand.js";
import { serveCommand } from "./commands/serveCommand.js";
import { validateCommand } from "./commands/validateCommand.js";

const studioDir = fileURLToPath(new URL("../studio/", import.meta.url));
const argv = process.argv.slice(2);
const program = createProgram({
  serve: async (options) => {
    process.exitCode = await serveCommand({ ...options, studioDir });
  },
  validate: async (designDir) => {
    process.exitCode = await validateCommand(designDir);
  },
  build: async (designDir) => {
    process.exitCode = await buildCommand({ designDir, studioDir });
  },
  export: async (options) => {
    process.exitCode = await exportCommand({ ...options, studioDir });
  },
  share: async (options) => {
    process.exitCode = await shareCommand({ ...options, studioDir, env: process.env });
  },
}, argv);

program.parseAsync(argv, { from: "user" }).catch((error: unknown) => {
  process.exitCode = error instanceof CommanderError ? error.exitCode : reportCommandError(errorMessage(error));
});
