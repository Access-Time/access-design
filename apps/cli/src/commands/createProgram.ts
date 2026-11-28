import { Command } from "commander";
import { parseArgs, type ParseArgsOptionsConfig } from "node:util";
import { errorMessage } from "./commandErrors.js";

export interface ServeArguments {
  designDir: string;
  port: number;
}

export interface CommandHandlers {
  serve(options: ServeArguments): Promise<void>;
  validate(designDir: string): Promise<void>;
}

export function createProgram(handlers: CommandHandlers, argv: readonly string[]): Command {
  const program = new Command()
    .name("access-design")
    .description("Review HTML designs in Studio, a read-only local browser app.")
    .argument("[design-folder]", "design folder to serve", ".design")
    .option("--port <number>", "local server port; use 0 for any free port", "4317")
    .helpOption(false)
    .option("-h, --help", "display help")
    .helpCommand(false)
    .allowExcessArguments()
    .enablePositionalOptions()
    .showHelpAfterError()
    .exitOverride()
    .action(async (designDir: string, options: { port: string; help?: boolean }) => {
      handleUsage(program, options.help, 1, argv);
      const port = parsePort(options.port);
      if (port === undefined) {
        program.error("The port must be a whole number from 0 to 65535.");
        return;
      }
      await handlers.serve({ designDir, port });
    });

  const validation = new Command("validate")
    .description("Check design files. Exit 0 when valid, 1 for errors, and 2 for usage errors.")
    .argument("[design-folder]", "design folder to validate", ".design")
    .helpOption(false)
    .option("-h, --help", "display help")
    .allowExcessArguments()
    .showHelpAfterError()
    .exitOverride((error) => {
      if (error.exitCode !== 0) error.exitCode = 2;
      throw error;
    })
    .action(async (designDir: string, options: { help?: boolean }) => {
      handleUsage(validation, options.help, 2, argv.slice(1));
      await handlers.validate(designDir);
    });

  // Later occurrences name a folder, including after -- or a server option.
  if (argv[0] === "validate") program.addCommand(validation);
  program.configureHelp({ visibleCommands: () => [validation] });
  return program;
}

function handleUsage(command: Command, help: boolean | undefined, exitCode: number, argv: readonly string[]): void {
  // Preserve legacy flag errors before help, using the Commander declarations.
  const options: ParseArgsOptionsConfig = {};
  for (const option of command.options) {
    options[option.attributeName()] = {
      type: option.required ? "string" : "boolean",
      ...(option.short ? { short: option.short.slice(1) } : {}),
    };
  }
  try {
    parseArgs({ args: [...argv], options, allowPositionals: true });
  } catch (error) {
    command.error(errorMessage(error), { exitCode });
  }
  // Help follows option parsing but precedes positional and port validation.
  if (help) command.help();
  if (command.args.length > 1) command.error("Give one design folder only.", { exitCode });
}

function parsePort(value: string): number | undefined {
  const port = Number(value);
  return /^\d+$/.test(value) && port <= 65535 ? port : undefined;
}
