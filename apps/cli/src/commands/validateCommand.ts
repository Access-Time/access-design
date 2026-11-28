import path from "node:path";
import { validateDesignFolder } from "../validation/validateDesignFolder.js";
import { checkDesignFolder } from "./checkDesignFolder.js";
import { reportCommandError } from "./commandErrors.js";
import { formatReport } from "./formatReport.js";

export async function validateCommand(designDir: string): Promise<number> {
  designDir = path.resolve(designDir);
  const folderProblem = await checkDesignFolder(designDir);
  if (folderProblem) return reportCommandError(folderProblem, 2);

  const report = await validateDesignFolder(designDir);
  console.log(formatReport(report, path.relative(process.cwd(), designDir) || "."));
  return report.diagnostics.some((diagnostic) => diagnostic.severity === "error") ? 1 : 0;
}
