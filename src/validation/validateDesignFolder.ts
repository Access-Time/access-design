import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { normalizeMetaName, readScreenMetadata } from "../design/screenMetadata.js";
import { isMissingPath, readWorkspace } from "../workspace/readWorkspace.js";
import type { Diagnostic, ValidationReport } from "./diagnostics.js";
import { readScreenDocument, type ScreenDocument } from "./screenDocument.js";

const screensFolder = "screens";

/**
 * Checks a design folder statically. It only reads files.
 * Screens come from the same discovery that the viewer uses.
 */
export async function validateDesignFolder(designDir: string): Promise<ValidationReport> {
  const diagnostics: Diagnostic[] = [];
  const screensProblem = await checkScreensFolder(designDir);
  if (screensProblem) diagnostics.push(screensProblem);
  const snapshot = await readWorkspace(designDir);
  for (const screen of snapshot.screens) {
    const source = await readText(path.join(designDir, screen.path));
    const document = readScreenDocument(source);
    diagnostics.push(...checkMetadata(screen.path, document));
  }
  return { screens: snapshot.screens.length, stylesheets: 0, diagnostics: sortDiagnostics(diagnostics) };
}

/** Screens live below `screens/`. An empty screens folder is valid. */
async function checkScreensFolder(designDir: string): Promise<Diagnostic | undefined> {
  const problem = (message: string): Diagnostic => ({
    severity: "error",
    code: "missing-screens-folder",
    path: screensFolder,
    message,
  });
  try {
    const info = await stat(path.join(designDir, screensFolder));
    return info.isDirectory() ? undefined : problem(`${screensFolder} is a file, not a folder. Put HTML screens in a folder named ${screensFolder}.`);
  } catch (error) {
    if (!isMissingPath(error)) throw error;
    return problem(`The design folder has no ${screensFolder} folder. Put HTML screens in ${screensFolder}/ inside the design folder.`);
  }
}

/** Applies the shared title and dimension rules, and points at the first offending tag. */
function checkMetadata(screenPath: string, document: ScreenDocument): Diagnostic[] {
  const fileName = screenPath.split("/").pop() ?? screenPath;
  return readScreenMetadata(document.head, fileName).diagnostics.map((diagnostic) => {
    const tag = document.head.meta.find((meta) => normalizeMetaName(meta.name) === diagnostic.metadataName);
    return {
      severity: "error",
      code: diagnostic.code,
      path: screenPath,
      ...tag?.position,
      message: diagnostic.message,
    };
  });
}

/** Decodes as UTF-8, as the viewer does for served HTML and CSS. */
async function readText(filePath: string): Promise<string> {
  return new TextDecoder().decode(await readFile(filePath));
}

function sortDiagnostics(diagnostics: Diagnostic[]): Diagnostic[] {
  return diagnostics.sort(
    (a, b) =>
      compareText(a.path, b.path) || (a.line ?? 0) - (b.line ?? 0) || (a.column ?? 0) - (b.column ?? 0) ||
      compareText(a.code, b.code),
  );
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
