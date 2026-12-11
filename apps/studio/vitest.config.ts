import { playwright } from "@vitest/browser-playwright";
import type { EmbeddedFiles } from "@access-design/shared/entryDocument";
import type { DesignFolderData } from "@access-design/shared/snapshot";
import { configDefaults, defineConfig } from "vitest/config";
import type { BrowserCommand } from "vitest/node";

// The rendering modules use the DOM and CSSOM (`@scope`, `CSSImportRule`, `adoptedStyleSheets`),
// the screen frame module mounts screens through them, and the canvas world shows its
// transform and pauses its animations through constructed stylesheets, and the canvas
// interaction replays real events on prepared screen links, so their specs run in Chromium.
// Other specs run in Node.
const browserSpecs = [
  "src/rendering/**/*.spec.ts",
  "src/components/ScreenFrame/watchScreenFrame.spec.ts",
  "src/components/ScreenFrame/loadScreen.spec.ts",
  "src/components/Canvas/worldTransform.spec.ts",
  "src/components/Canvas/worldAnimationPause.spec.ts",
  "src/components/Canvas/canvasInteraction.spec.ts",
];

/** A design folder as `access-design export` embeds it: every screen and the files they use. */
export interface EmbeddedDesignFolder {
  data: DesignFolderData;
  files: EmbeddedFiles;
}

/**
 * Runs the export code of the CLI in Node for a design folder relative to the
 * Studio app, so a browser spec can prepare each exported screen from it.
 */
const embedDesignFolder: BrowserCommand<[designDir: string], EmbeddedDesignFolder> = async ({ project }, designDir) => {
  const cli = `${project.config.root}/../cli/src`;
  const folder = `${project.config.root}/${designDir}`;
  const { readDesignFolderData } = await project.import<{
    readDesignFolderData(designDir: string): Promise<DesignFolderData>;
  }>(`${cli}/designFolder/readDesignFolderData.ts`);
  const { embedDesignFiles } = await project.import<{
    embedDesignFiles(designDir: string, screenPaths: readonly string[]): Promise<EmbeddedFiles>;
  }>(`${cli}/exportCanvas/embedDesignFiles.ts`);
  const data = await readDesignFolderData(folder);
  return { data, files: await embedDesignFiles(folder, data.screens.map((screen) => screen.path)) };
};

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "node",
          include: ["src/**/*.spec.{ts,tsx}", "build/**/*.spec.ts"],
          exclude: [...configDefaults.exclude, ...browserSpecs],
          environment: "node",
        },
      },
      {
        test: {
          name: "browser",
          include: browserSpecs,
          browser: {
            enabled: true,
            provider: playwright(),
            headless: true,
            screenshotFailures: false,
            instances: [{ browser: "chromium" }],
            commands: { embedDesignFolder },
          },
        },
      },
    ],
  },
});
