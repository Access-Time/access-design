import { Command } from "commander";
import { parseArgs, type ParseArgsOptionsConfig } from "node:util";
import { errorMessage } from "./commandErrors.js";

export interface ServeArguments {
  designDir: string;
  port: number;
  /** True when the person passed --port, even with the default value. */
  portGiven: boolean;
}

export interface ExportArguments {
  designDir: string;
  selectors: string[];
  output: string;
}

export interface ShareArguments {
  designDir: string;
  selectors: string[];
  server?: string;
}

export interface CommandHandlers {
  serve(options: ServeArguments): Promise<void>;
  validate(designDir: string): Promise<void>;
  build(designDir: string): Promise<void>;
  export(options: ExportArguments): Promise<void>;
  share(options: ShareArguments): Promise<void>;
}

/**
 * `run` is the default command, so `access-design [design-folder]` still runs
 * the live canvas. A command name counts only as the first argument.
 */
export function createProgram(handlers: CommandHandlers, argv: readonly string[]): Command {
  const program = runOptions(new Command(), handlers, argv)
    .name("access-design")
    .description("Review HTML designs in Studio, a read-only browser app. Runs the live canvas by default.")
    .helpCommand(false)
    .enablePositionalOptions()
    .exitOverride();

  const run = runOptions(new Command("run"), handlers, argv.slice(1))
    .description("Serve Studio with live updates. This is the default command.")
    .exitOverride();

  const build = new Command("build")
    .description("Write index.html into the design folder for static HTTP hosting, then exit.")
    .argument("[design-folder]", "design folder to build", ".design")
    .helpOption(false)
    .option("-h, --help", "display help")
    .allowExcessArguments()
    .showHelpAfterError()
    .exitOverride()
    .action(async (designDir: string, options: { help?: boolean }) => {
      handleUsage(build, options.help, 1, argv.slice(1));
      await handlers.build(designDir);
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
  const exportCanvas = new Command("export")
    .description("Export selected screens to one interactive HTML file.")
    .argument("<screen...>", "screen names or paths relative to the design folder")
    .option("--design-folder <path>", "design folder to read", ".design")
    .requiredOption("-o, --output <file>", "HTML file to create")
    .showHelpAfterError()
    .exitOverride()
    .action(async (selectors: string[], options: { designFolder: string; output: string }) => {
      await handlers.export({ designDir: options.designFolder, selectors, output: options.output });
    });

  const share = new Command("share")
    .description("Share selected screens at a temporary public link.")
    .argument("<screen...>", "screen names or paths relative to the design folder")
    .option("--design-folder <path>", "design folder to read", ".design")
    .option("--server <url>", "share server to use instead of the public one")
    .showHelpAfterError()
    .exitOverride()
    .action(async (selectors: string[], options: { designFolder: string; server?: string }) => {
      await handlers.share({ designDir: options.designFolder, selectors, server: options.server });
    });

  const commands = [run, build, exportCanvas, share, validation];
  const named = commands.find((command) => command.name() === argv[0]);
  if (named) program.addCommand(named);
  program.configureHelp({ visibleCommands: () => commands });
  return program;
}

/** The arguments and options of the live canvas, shared by the default command and `run`. */
function runOptions(command: Command, handlers: CommandHandlers, argv: readonly string[]): Command {
  return command
    .argument("[design-folder]", "design folder to serve", ".design")
    .option("--port <number>", "local server port; if it is busy, the command stops; without this option, Studio uses the next free port; use 0 for any free port", "4317")
    .helpOption(false)
    .option("-h, --help", "display help")
    .allowExcessArguments()
    .showHelpAfterError()
    .action(async (designDir: string, options: { port: string; help?: boolean }) => {
      handleUsage(command, options.help, 1, argv);
      const port = parsePort(options.port);
      if (port === undefined) {
        command.error("The port must be a whole number from 0 to 65535.");
        return;
      }
      await handlers.serve({ designDir, port, portGiven: command.getOptionValueSource("port") !== "default" });
    });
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
