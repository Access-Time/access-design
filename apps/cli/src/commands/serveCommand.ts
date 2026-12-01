import path from "node:path";
import { readEntryDocumentTemplate } from "../entryDocument/entryDocument.js";
import { NoFreePortError, PortInUseError, startServer } from "../server/startServer.js";
import { checkDesignFolder } from "./checkDesignFolder.js";
import { errorMessage, reportCommandError } from "./commandErrors.js";
import type { ServeArguments } from "./createProgram.js";

interface ServeOptions extends ServeArguments {
  studioDir: string;
}

export async function serveCommand(options: ServeOptions): Promise<number> {
  const designDir = path.resolve(options.designDir);
  const folderProblem = await checkDesignFolder(designDir);
  if (folderProblem) return reportCommandError(folderProblem);

  const template = await readEntryDocumentTemplate(options.studioDir);
  let server;
  try {
    server = await startServer({ designDir, template, port: options.port, tryHigherPorts: !options.portGiven });
  } catch (error) {
    if (error instanceof PortInUseError) {
      return reportCommandError(`${error.message} Choose another port with --port <number>, or use --port 0 for any free port.`);
    }
    if (error instanceof NoFreePortError) {
      return reportCommandError(`${error.message} Choose a free port with --port <number>, or use --port 0 for any free port.`);
    }
    throw error;
  }

  console.log(`Access Design is serving ${designDir}`);
  if (options.port !== 0 && server.port !== options.port) {
    console.log(`Port ${options.port} is already in use. Access Design uses port ${server.port}.`);
  }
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
