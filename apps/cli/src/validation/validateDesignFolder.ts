import { readFile } from "node:fs/promises";
import path from "node:path";
import { resolvePageArrangement, type ArrangementScreen } from "@access-design/shared/screenArrangement";
import {
  arrangementMetadataNames,
  normalizeMetaName,
  readScreenMetadata,
  type ArrangementMetadata,
  type ScreenMetadata,
} from "@access-design/shared/screenMetadata";
import { resolveScreenLink, type ScreenLinkUnavailableReason } from "@access-design/shared/screenLinks";
import type { ScreenRecord } from "@access-design/shared/snapshot";
import { locateScreensFolder, readDesignFolder } from "../designFolder/readDesignFolder.js";
import { readCssFacts, type CssFacts, type CssReference } from "./cssFacts.js";
import type { Diagnostic, ValidationReport } from "./diagnostics.js";
import { LocalReferences } from "./localReferences.js";
import { checkRootSize } from "./rootSize.js";
import {
  readScreenDocument,
  type LocatedMetaTag,
  type LocatedScreenLink,
  type ResourceReference,
  type ScreenDocument,
  type SourcePosition,
} from "./screenDocument.js";

const screensFolder = "screens";

export async function validateDesignFolder(designDir: string): Promise<ValidationReport> {
  const run = new ValidationRun(designDir);
  return run.validate();
}

class ValidationRun {
  private readonly diagnostics: Diagnostic[] = [];
  private readonly references: LocalReferences;
  private readonly stylesheets = new Set<string>();
  private readonly pendingStylesheets: string[] = [];
  /** Screens grouped by page path, for arrangement checks across screens. */
  private readonly pageArrangements = new Map<string, LocatedArrangement[]>();

  constructor(private readonly designDir: string) {
    this.references = new LocalReferences(designDir);
  }

  async validate(): Promise<ValidationReport> {
    await this.checkScreensFolder();
    let screens: ScreenRecord[] = [];
    try {
      screens = (await readDesignFolder(this.designDir)).screens;
    } catch (error) {
      this.reportUnreadable(screensFolder, error, "folder");
    }
    const screenPaths = new Set(screens.map((screen) => screen.path));
    for (const screen of screens) await this.checkScreen(screen, screenPaths);
    this.checkArrangementConflicts();
    for (let next = this.pendingStylesheets.shift(); next !== undefined; next = this.pendingStylesheets.shift()) {
      await this.checkStylesheet(next);
    }
    return {
      screenCount: screens.length,
      stylesheetCount: this.stylesheets.size,
      diagnostics: sortDiagnostics(this.diagnostics),
    };
  }

  /** An empty screens folder is valid. */
  private async checkScreensFolder(): Promise<void> {
    const report = (code: string, message: string): void => {
      this.diagnostics.push({ severity: "error", code, path: screensFolder, message });
    };
    const { status } = await locateScreensFolder(this.designDir);
    if (status === "missing") {
      report("missing-screens-folder", `The design folder has no ${screensFolder} folder. Put HTML screens in ${screensFolder}/ inside the design folder.`);
    } else if (status === "not-a-folder") {
      report("missing-screens-folder", `${screensFolder} is a file, not a folder. Put HTML screens in a folder named ${screensFolder}.`);
    } else if (status === "outside-design-folder") {
      report(
        "screens-folder-outside-design-folder",
        `${screensFolder} is a link that resolves outside the design folder, which Studio cannot serve. Move the screens into the design folder, or link to a folder inside it.`,
      );
    }
  }

  private async checkScreen({ path: screenPath, page }: ScreenRecord, screenPaths: ReadonlySet<string>): Promise<void> {
    const source = await this.readText(screenPath);
    if (source === undefined) return;
    const document = readScreenDocument(source);
    const metadata = this.checkMetadata(screenPath, document);
    this.collectArrangementMetadata(screenPath, page, document, metadata.arrangementMetadata);
    if (document.quirksMode) {
      this.diagnostics.push({
        severity: "warning",
        code: "quirks-mode",
        path: screenPath,
        line: 1,
        column: 1,
        message:
          "The screen has no <!doctype html>, so it renders in quirks mode when opened on its own but in standards mode in Studio. Start the file with <!doctype html>.",
      });
    }
    for (const link of document.stylesheetLinks) await this.checkReference(link, screenPath, true);
    for (const link of document.screenLinks) this.checkScreenLink(link, screenPath, screenPaths);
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

  /** Report CSS in a style attribute at the attribute position. */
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

  private checkScreenLink({ value, position }: LocatedScreenLink, screenPath: string, screenPaths: ReadonlySet<string>): void {
    const result = resolveScreenLink(screenPath, value, screenPaths);
    if (result.kind === "screen") return;
    this.diagnostics.push({
      severity: "error",
      code: "invalid-screen-link",
      path: screenPath,
      ...position,
      message: screenLinkMessage(value, result.reason),
    });
  }

  /** Report the dimension and arrangement metadata errors of one screen. */
  private checkMetadata(screenPath: string, document: ScreenDocument): ScreenMetadata {
    const fileName = screenPath.split("/").pop() ?? screenPath;
    const metadata = readScreenMetadata(document.head, fileName);
    for (const diagnostic of [...metadata.diagnostics, ...metadata.arrangementMetadata.diagnostics]) {
      this.diagnostics.push({
        severity: "error",
        code: diagnostic.code,
        path: screenPath,
        ...findMetaTag(document, diagnostic.metadataName)?.position,
        message: diagnostic.message,
      });
    }
    return metadata;
  }

  /** Keep the arrangement metadata of each screen by page, for `checkArrangementConflicts`. */
  private collectArrangementMetadata(
    screenPath: string,
    page: string,
    document: ScreenDocument,
    arrangementMetadata: ArrangementMetadata,
  ): void {
    const screens = this.pageArrangements.get(page) ?? [];
    screens.push({
      path: screenPath,
      arrangementMetadata,
      position: findMetaTag(document, arrangementMetadataNames.column)?.position,
    });
    this.pageArrangements.set(page, screens);
  }

  /** Report each conflict at every involved screen, at its column tag. */
  private checkArrangementConflicts(): void {
    for (const screens of this.pageArrangements.values()) {
      const positions = new Map(screens.map((screen) => [screen.path, screen.position]));
      for (const conflict of resolvePageArrangement(screens).diagnostics) {
        for (const screenPath of conflict.paths) {
          this.diagnostics.push({
            severity: "error",
            code: conflict.code,
            path: screenPath,
            ...positions.get(screenPath),
            message: conflict.message,
          });
        }
      }
    }
  }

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

interface LocatedArrangement extends ArrangementScreen {
  position: SourcePosition | undefined;
}

function findMetaTag(document: ScreenDocument, metadataName: string): LocatedMetaTag | undefined {
  return document.head.meta.find((meta) => normalizeMetaName(meta.name) === metadataName);
}

function screenLinkMessage(value: string, reason: ScreenLinkUnavailableReason): string {
  switch (reason) {
    case "empty":
      return "The screen link is empty. Write the path of a screen file, relative to this screen.";
    case "external":
      return `The screen link "${value}" is external. Write a relative path to a screen file, not a URL or an absolute path.`;
    case "not-a-screen":
      return `The screen link "${value}" is not a screen. Write a path to an HTML file inside ${screensFolder}/.`;
    case "missing":
      return `The screen link "${value}" is missing: no screen has that path. Correct the path, relative to this screen, or add the screen.`;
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
