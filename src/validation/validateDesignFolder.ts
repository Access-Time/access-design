import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { normalizeMetaName, readScreenMetadata } from "../design/screenMetadata.js";
import { isMissingPath, readWorkspace } from "../workspace/readWorkspace.js";
import { readCssFacts, type CssFacts, type CssReference } from "./cssFacts.js";
import type { Diagnostic, ValidationReport } from "./diagnostics.js";
import { LocalReferences } from "./localReferences.js";
import { checkRootSize } from "./rootSize.js";
import { readScreenDocument, type ResourceReference, type ScreenDocument, type SourcePosition } from "./screenDocument.js";

const screensFolder = "screens";

/**
 * Checks a design folder statically. It only reads files.
 * Screens come from the same discovery that the viewer uses.
 * docs/validation.md describes every check.
 */
export async function validateDesignFolder(designDir: string): Promise<ValidationReport> {
  const run = new ValidationRun(designDir);
  return run.validate();
}

class ValidationRun {
  private readonly diagnostics: Diagnostic[] = [];
  private readonly references: LocalReferences;
  /** Stylesheets already queued, by path relative to the design folder. */
  private readonly stylesheets = new Set<string>();
  private readonly pendingStylesheets: string[] = [];

  constructor(private readonly designDir: string) {
    this.references = new LocalReferences(designDir);
  }

  async validate(): Promise<ValidationReport> {
    await this.checkScreensFolder();
    let screens: string[] = [];
    try {
      screens = (await readWorkspace(this.designDir)).screens.map((screen) => screen.path);
    } catch (error) {
      this.reportUnreadable(screensFolder, error, "folder");
    }
    for (const screen of screens) await this.checkScreen(screen);
    for (let next = this.pendingStylesheets.shift(); next !== undefined; next = this.pendingStylesheets.shift()) {
      await this.checkStylesheet(next);
    }
    return {
      screens: screens.length,
      stylesheets: this.stylesheets.size,
      diagnostics: sortDiagnostics(this.diagnostics),
    };
  }

  /** Screens live below `screens/`. An empty screens folder is valid. */
  private async checkScreensFolder(): Promise<void> {
    const report = (message: string): void => {
      this.diagnostics.push({ severity: "error", code: "missing-screens-folder", path: screensFolder, message });
    };
    try {
      const info = await stat(path.join(this.designDir, screensFolder));
      if (!info.isDirectory()) {
        report(`${screensFolder} is a file, not a folder. Put HTML screens in a folder named ${screensFolder}.`);
      }
    } catch (error) {
      if (!isMissingPath(error)) throw error;
      report(`The design folder has no ${screensFolder} folder. Put HTML screens in ${screensFolder}/ inside the design folder.`);
    }
  }

  private async checkScreen(screenPath: string): Promise<void> {
    const source = await this.readText(screenPath);
    if (source === undefined) return;
    const document = readScreenDocument(source);
    this.checkMetadata(screenPath, document);
    if (document.quirksMode) {
      this.diagnostics.push({
        severity: "warning",
        code: "quirks-mode",
        path: screenPath,
        line: 1,
        column: 1,
        message:
          "The screen has no <!doctype html>, so it renders in quirks mode when opened on its own but in standards mode in the viewer. Start the file with <!doctype html>.",
      });
    }
    for (const link of document.stylesheetLinks) await this.checkReference(link, screenPath, true);
    for (const reference of document.references) await this.checkReference(reference, screenPath, false);
    for (const css of document.embeddedCss) {
      if (css.kind === "style element") {
        await this.checkCss(readCssFacts(css.text, { context: "stylesheet", start: css.position }), screenPath);
      } else {
        const onRoot = css.element === "html" || css.element === "body";
        await this.checkCss(readCssFacts(css.text, { context: "declarationList", onRoot }), screenPath, css.position);
      }
    }
  }

  private async checkStylesheet(stylesheetPath: string): Promise<void> {
    const source = await this.readText(stylesheetPath);
    if (source === undefined) return;
    await this.checkCss(readCssFacts(source, { context: "stylesheet" }), stylesheetPath);
  }

  /**
   * Checks CSS references relative to `fromPath`, and screen root sizes.
   * CSS from a `style` attribute is reported at `styleAttribute`, the attribute's position.
   */
  private async checkCss(facts: CssFacts, fromPath: string, styleAttribute?: SourcePosition): Promise<void> {
    const located = (reference: CssReference): ResourceReference => ({
      label: styleAttribute ? `style attribute ${reference.label}` : reference.label,
      url: reference.url,
      position: styleAttribute ?? reference.position,
    });
    for (const reference of facts.imports) await this.checkReference(located(reference), fromPath, true);
    for (const reference of facts.urls) await this.checkReference(located(reference), fromPath, false);
    for (const declaration of facts.rootSizes) {
      const problem = checkRootSize(declaration);
      if (problem) this.diagnostics.push({ ...problem, path: fromPath, ...(styleAttribute ?? declaration.position) });
    }
  }

  /** Reports a reference that cannot load. Queues stylesheets that exist for their own checks. */
  private async checkReference(reference: ResourceReference, fromPath: string, isStylesheet: boolean): Promise<void> {
    const result = await this.references.resolve(reference.url, fromPath, reference.label);
    if (result === undefined) return;
    if (!result.ok) {
      this.diagnostics.push({
        severity: "error",
        code: result.code,
        path: fromPath,
        ...reference.position,
        message: result.message,
      });
      return;
    }
    if (isStylesheet && !this.stylesheets.has(result.path)) {
      this.stylesheets.add(result.path);
      this.pendingStylesheets.push(result.path);
    }
  }

  /** Applies the shared title and dimension rules, and points at the first offending tag. */
  private checkMetadata(screenPath: string, document: ScreenDocument): void {
    const fileName = screenPath.split("/").pop() ?? screenPath;
    for (const diagnostic of readScreenMetadata(document.head, fileName).diagnostics) {
      const tag = document.head.meta.find((meta) => normalizeMetaName(meta.name) === diagnostic.metadataName);
      this.diagnostics.push({
        severity: "error",
        code: diagnostic.code,
        path: screenPath,
        ...tag?.position,
        message: diagnostic.message,
      });
    }
  }

  /** Decodes as UTF-8, as the viewer does for served HTML and CSS. Reports a file that cannot be read. */
  private async readText(relativePath: string): Promise<string | undefined> {
    try {
      return new TextDecoder().decode(await readFile(path.join(this.designDir, relativePath)));
    } catch (error) {
      this.reportUnreadable(relativePath, error, "file");
      return undefined;
    }
  }

  private reportUnreadable(fallbackPath: string, error: unknown, kind: "file" | "folder"): void {
    const code = error instanceof Error && "code" in error && typeof error.code === "string" ? error.code : undefined;
    // Node.js errors name the absolute path. Report it relative to the design folder instead.
    const failedPath =
      error instanceof Error && "path" in error && typeof error.path === "string"
        ? path.relative(this.designDir, error.path).split(path.sep).join("/")
        : fallbackPath;
    const isFolder = kind === "folder" || (error instanceof Error && "syscall" in error && error.syscall === "scandir");
    this.diagnostics.push({
      severity: "error",
      code: "unreadable-path",
      path: failedPath || fallbackPath,
      message: `The ${isFolder ? "folder" : "file"} cannot be read${code ? ` (${code})` : ""}. Check its permissions.`,
    });
  }
}

function sortDiagnostics(diagnostics: Diagnostic[]): Diagnostic[] {
  return diagnostics.sort(
    (a, b) =>
      compareText(a.path, b.path) ||
      (a.line ?? 0) - (b.line ?? 0) ||
      (a.column ?? 0) - (b.column ?? 0) ||
      compareText(a.code, b.code) ||
      compareText(a.message, b.message),
  );
}

function compareText(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}
