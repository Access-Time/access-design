import { readdir, realpath, stat } from "node:fs/promises";
import path from "node:path";
import { designResourcePrefix } from "../design/snapshot.js";
import { isMissingPath } from "../workspace/readWorkspace.js";

/** A reference resolved to a file inside the design folder. */
export interface ResolvedFile {
  ok: true;
  /** Path relative to the design folder, with forward slashes. */
  path: string;
  absolutePath: string;
}

export interface ReferenceProblem {
  ok: false;
  code: "missing-resource" | "resource-case-mismatch" | "reference-outside-design-folder";
  message: string;
}

/** A placeholder origin. Only URL path resolution matters; nothing is fetched. */
const viewerOrigin = "http://access-design.invalid";

/**
 * Resolves local references the way the viewer loads them: relative to the
 * file that contains them, below the `/design/` route of the local server.
 * Only reads the file system. Directory listings are cached for one run.
 */
export class LocalReferences {
  private readonly listings = new Map<string, Promise<string[] | undefined>>();
  private realDesignDir: Promise<string> | undefined;

  constructor(private readonly designDir: string) {}

  /**
   * Returns `undefined` for references that are not local files: empty values,
   * fragments (`#id`), and URLs with a scheme (`https:`, `data:`) or host (`//cdn`).
   */
  async resolve(url: string, fromPath: string, label: string): Promise<ResolvedFile | ReferenceProblem | undefined> {
    const trimmed = url.replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, "");
    if (trimmed === "" || trimmed.startsWith("#") || /^[a-z][a-z0-9+.-]*:/i.test(trimmed) || /^[/\\]{2}/.test(trimmed)) {
      return undefined;
    }
    const subject = `The ${label} reference ${JSON.stringify(url)}`;
    if (/^[/\\]/.test(trimmed)) {
      return outside(
        `${subject} starts with "/", so it resolves against the viewer's server root, not the design folder. Use a path relative to this file.`,
      );
    }

    const base = new URL(`${designResourcePrefix}${fromPath.split("/").map(encodeURIComponent).join("/")}`, viewerOrigin);
    const { pathname } = new URL(trimmed, base);
    if (!pathname.startsWith(designResourcePrefix)) {
      return outside(
        `${subject} resolves outside the design folder, which the viewer cannot serve. Move the file into the design folder and use a relative path.`,
      );
    }
    let relativePath: string;
    try {
      relativePath = decodeURIComponent(pathname.slice(designResourcePrefix.length));
    } catch {
      return missing(`${subject} is not a valid percent-encoded path.`);
    }
    return this.findFile(relativePath, subject);
  }

  /** Walks the path one segment at a time, so letter case is checked on every file system. */
  private async findFile(relativePath: string, subject: string): Promise<ResolvedFile | ReferenceProblem> {
    const segments = relativePath.split("/");
    const shownPath = relativePath === "" ? "the design folder itself" : relativePath;
    if (segments.some((segment) => segment === "")) {
      return missing(`${subject} resolves to ${shownPath}, which is a folder, not a file.`);
    }

    let directory = this.designDir;
    const actual: string[] = [];
    for (const segment of segments) {
      const names = await this.list(directory);
      const exact = names?.includes(segment) ? segment : undefined;
      const match = exact ?? names?.find((name) => name.toLowerCase() === segment.toLowerCase());
      if (match === undefined) return missing(`${subject} resolves to ${relativePath}, which does not exist.`);
      actual.push(match);
      directory = path.join(directory, match);
    }

    const actualPath = actual.join("/");
    if (actualPath !== relativePath) {
      return {
        ok: false,
        code: "resource-case-mismatch",
        message: `${subject} resolves to ${relativePath}, but the file is named ${actualPath}. Match the letter case exactly, or the reference breaks on case-sensitive file systems.`,
      };
    }

    let info;
    let real;
    try {
      info = await stat(directory);
      real = await realpath(directory);
    } catch (error) {
      if (!isMissingPath(error)) throw error;
      return missing(`${subject} resolves to ${relativePath}, a link whose target does not exist.`);
    }
    if (!isInside(await this.realDesign(), real)) {
      return outside(
        `${subject} resolves to ${relativePath}, a link to a file outside the design folder, which the viewer cannot serve. Copy the file into the design folder.`,
      );
    }
    if (!info.isFile()) return missing(`${subject} resolves to ${relativePath}, which is a folder, not a file.`);
    return { ok: true, path: relativePath, absolutePath: directory };
  }

  private list(directory: string): Promise<string[] | undefined> {
    let listing = this.listings.get(directory);
    if (!listing) {
      listing = readdir(directory).catch((error: unknown) => {
        if (isMissingPath(error)) return undefined;
        throw error;
      });
      this.listings.set(directory, listing);
    }
    return listing;
  }

  private realDesign(): Promise<string> {
    this.realDesignDir ??= realpath(this.designDir);
    return this.realDesignDir;
  }
}

function missing(message: string): ReferenceProblem {
  return { ok: false, code: "missing-resource", message };
}

function outside(message: string): ReferenceProblem {
  return { ok: false, code: "reference-outside-design-folder", message };
}

function isInside(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  return relative === "" || (relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative));
}
