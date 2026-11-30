import { readFile } from "node:fs/promises";
import path from "node:path";
import { entryDocumentTemplateName } from "@access-design/shared/entryDocument";
import { PortInUseError, startServer } from "../server/startServer.js";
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

  const template = await readFile(path.join(options.studioDir, entryDocumentTemplateName), "utf8");
  let server;
  try {
    server = await startServer({ designDir, template, port: options.port });
  } catch (error) {
    if (error instanceof PortInUseError) {
      return reportCommandError(`${error.message} Choose another port with --port <number>, or use --port 0 for any free port.`);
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
