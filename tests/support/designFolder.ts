import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

export type DesignFiles = Record<string, string | Buffer>;

export interface DisposableDesignFolder {
  /** The project directory that holds the `.design` folder. */
  projectDir: string;
  /** The `.design` folder itself. */
  designDir: string;
  dispose(): Promise<void>;
}

/**
 * Creates `<tmp>/project/.design` with the given files and extra empty folders.
 * All paths are relative to `.design`.
 */
export async function createDesignFolder(
  files: DesignFiles,
  emptyFolders: string[] = [],
): Promise<DisposableDesignFolder> {
  const projectDir = await mkdtemp(path.join(tmpdir(), "access-design-test-"));
  const designDir = path.join(projectDir, ".design");
  await mkdir(designDir);
  for (const folder of emptyFolders) await mkdir(path.join(designDir, folder), { recursive: true });
  for (const [relativePath, contents] of Object.entries(files)) {
    const target = path.join(designDir, relativePath);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, contents);
  }
  return {
    projectDir,
    designDir,
    dispose: () => rm(projectDir, { recursive: true, force: true }),
  };
}

/** Maps every file and folder below `dir` to a content hash, so tests can prove bytes are unchanged. */
export async function snapshotTree(dir: string): Promise<Record<string, string>> {
  const snapshot: Record<string, string> = {};
  async function visit(current: string): Promise<void> {
    const entries = await readdir(current, { withFileTypes: true });
    for (const entry of entries) {
      const fullPath = path.join(current, entry.name);
      const key = path.relative(dir, fullPath);
      if (entry.isDirectory()) {
        snapshot[`${key}/`] = "dir";
        await visit(fullPath);
      } else {
        snapshot[key] = createHash("sha256").update(await readFile(fullPath)).digest("hex");
      }
    }
  }
  await visit(dir);
  return snapshot;
}
