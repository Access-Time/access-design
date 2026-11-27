#!/usr/bin/env node
import { stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { PortInUseError, startServer } from "../server/startServer.js";
import { isMissingPath } from "../workspace/readWorkspace.js";

const defaultDesignFolder = ".design";
const defaultPort = 4317;
const viewerDir = fileURLToPath(new URL("../viewer/", import.meta.url));

const usage = `Usage: access-design [design-folder] [--port <number>]

Serves a design folder (default: ./${defaultDesignFolder}) in a local browser viewer.
The viewer only reads the folder. It never creates or changes files.`;

async function main(argv: string[]): Promise<number> {
  let parsed;
  try {
    parsed = parseArgs({
      args: argv,
      allowPositionals: true,
      options: { port: { type: "string" }, help: { type: "boolean", short: "h" } },
    });
  } catch (error) {
    return fail(`${errorMessage(error)}\n\n${usage}`);
  }
  if (parsed.values.help) {
    console.log(usage);
    return 0;
  }
  if (parsed.positionals.length > 1) return fail(`Give one design folder only.\n\n${usage}`);

  const port = parsePort(parsed.values.port);
  if (port === undefined) return fail(`The port must be a whole number from 0 to 65535.\n\n${usage}`);

  const designDir = path.resolve(parsed.positionals[0] ?? defaultDesignFolder);
  const folderProblem = await checkDesignFolder(designDir);
  if (folderProblem) return fail(folderProblem);

  let server;
  try {
    server = await startServer({ designDir, viewerDir, port });
  } catch (error) {
    if (error instanceof PortInUseError) {
      return fail(`${error.message} Choose another port with --port <number>, or use --port 0 for any free port.`);
    }
    throw error;
  }

  console.log(`Access Design is serving ${designDir}`);
  console.log(`Open ${server.url}`);

  const running = server;
  await new Promise<void>((resolve) => {
    const stop = (): void => {
      process.off("SIGINT", stop);
      process.off("SIGTERM", stop);
      running.close().then(resolve, (error: unknown) => {
        console.error(`access-design: could not stop cleanly: ${errorMessage(error)}`);
        resolve();
      });
    };
    process.on("SIGINT", stop);
    process.on("SIGTERM", stop);
  });
  return 0;
}

async function checkDesignFolder(designDir: string): Promise<string | undefined> {
  try {
    const info = await stat(designDir);
    return info.isDirectory() ? undefined : `The design folder path is not a folder: ${designDir}`;
  } catch (error) {
    if (isMissingPath(error)) {
      return `Design folder not found: ${designDir}\nCreate the folder yourself, or pass the path of an existing design folder.`;
    }
    throw error;
  }
}

function parsePort(value: string | undefined): number | undefined {
  if (value === undefined) return defaultPort;
  if (!/^\d+$/.test(value)) return undefined;
  const port = Number(value);
  return port <= 65535 ? port : undefined;
}

function fail(message: string): number {
  console.error(`access-design: ${message}`);
  return 1;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

main(process.argv.slice(2)).then(
  (code) => {
    process.exitCode = code;
  },
  (error: unknown) => {
    console.error(`access-design: ${errorMessage(error)}`);
    process.exitCode = 1;
  },
);
