import { readFile } from "node:fs/promises";
import type { EmbeddedFiles } from "@access-design/shared/entryDocument";
import { isLocalReference } from "@access-design/shared/resourceRules";
import { contentTypeFor } from "../server/contentTypes.js";
import { readCssFacts, type CssSourceOptions } from "../validation/cssFacts.js";
import { LocalReferences } from "../validation/localReferences.js";
import { readScreenDocument, type ResourceReference } from "../validation/screenDocument.js";

export async function embedDesignFiles(designDir: string, screenPaths: readonly string[]): Promise<EmbeddedFiles> {
  const bundle = new DesignFileBundle(designDir);
  for (const screenPath of screenPaths) await bundle.addScreen(screenPath);
  return bundle.files();
}

class DesignFileBundle {
  private readonly references: LocalReferences;
  private readonly text = new Map<string, string>();
  private readonly assets = new Map<string, string>();

  constructor(designDir: string) {
    this.references = new LocalReferences(designDir);
  }

  files(): EmbeddedFiles {
    return { text: Object.fromEntries(this.text), assets: Object.fromEntries(this.assets) };
  }

  async addScreen(screenPath: string): Promise<void> {
    const url = screenPath.split("/").map(encodeURIComponent).join("/");
    const file = await this.requireLocalFile({ url, label: "screen" }, "");
    if (!file) throw new Error(`Could not read screen ${screenPath}.`);
    const source = await readFile(file.absolutePath, "utf8");
    if (source.trim() === "") throw new Error(`Screen ${screenPath} is empty.`);
    this.text.set(screenPath, source);
    const screen = readScreenDocument(source);
    for (const link of screen.stylesheetLinks) await this.addStylesheet(link, screenPath);
    for (const reference of screen.references) await this.addAsset(reference, screenPath);
    for (const css of screen.embeddedCss) {
      await this.addCss(css.text, screenPath, { context: css.kind === "style element" ? "stylesheet" : "declarationList" });
    }
  }

  private async addCss(source: string, fromPath: string, options: CssSourceOptions): Promise<void> {
    const css = readCssFacts(source, options);
    for (const reference of css.urls) await this.addAsset(reference, fromPath);
    for (const reference of css.imports) await this.addStylesheet(reference, fromPath);
  }

  private async addStylesheet(reference: FileReference, fromPath: string): Promise<void> {
    const file = await this.requireLocalFile(reference, fromPath);
    if (!file || this.text.has(file.path)) return;
    const source = await readFile(file.absolutePath, "utf8");
    this.text.set(file.path, source);
    await this.addCss(source, file.path, { context: "stylesheet" });
  }

  private async addAsset(reference: FileReference, fromPath: string): Promise<void> {
    if (/^<use (?:xlink:)?href>$/.test(reference.label) && reference.url.trim() !== "" && !reference.url.trim().startsWith("#")) {
      throw new Error(`${fromPath}: SVG <use> references outside the screen cannot be exported. Inline the SVG symbol and use a #fragment reference.`);
    }
    const file = await this.requireLocalFile(reference, fromPath);
    if (!file || this.assets.has(file.path)) return;
    const bytes = await readFile(file.absolutePath);
    const mediaType = contentTypeFor(file.path).replace("; ", ";");
    this.assets.set(file.path, `data:${mediaType};base64,${bytes.toString("base64")}`);
  }

  private async requireLocalFile({ url, label }: FileReference, fromPath: string) {
    const value = url.trim().replace(/[\t\r\n]/g, "");
    if (!isLocalReference(value) && value !== "" && !value.startsWith("#") && !/^data:/i.test(value)) {
      throw new Error(`${fromPath}: The ${label} reference ${JSON.stringify(url)} is external. Copy the resource into the design folder before exporting.`);
    }
    const result = await this.references.resolve(url, fromPath, label);
    if (result && !result.ok) throw new Error(`${fromPath || url}: ${result.message}`);
    return result;
  }
}

type FileReference = Pick<ResourceReference, "label" | "url">;
