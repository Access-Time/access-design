import { readFile } from "node:fs/promises";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { staticCanvasTemplateName } from "@access-design/shared/staticCanvas";
import { inlineEntryDocument } from "./build/inlineEntryDocument";

const noticesFileName = "THIRD-PARTY-LICENSES.md";

/**
 * The minified bundle drops license comments. Vite writes the notices of the
 * bundled npm packages (React) to `noticesFileName`. The Lucide icon shapes are
 * vendored source, not an npm package, so their ISC notice is added here.
 */
function vendoredNotices(): Plugin {
  return {
    name: "access-design:vendored-notices",
    apply: "build",
    generateBundle: {
      order: "post",
      async handler(_options, bundle) {
        const notices = bundle[noticesFileName];
        if (notices?.type !== "asset") throw new Error(`Vite did not write ${noticesFileName}.`);
        const lucide = await readFile(new URL("src/components/LucideIcon/LICENSE", import.meta.url), "utf8");
        notices.source = `${String(notices.source)}\n## Lucide icon shapes (ISC), vendored in Studio\n\n${lucide.trim()}\n`;
      },
    },
  };
}

/**
 * Adds the template of the static entry document: the Studio page with its
 * script and stylesheet inside. Studio served by the CLI and the static entry
 * document run the same bundle; the entry document carries its own data.
 */
function staticCanvasTemplate(): Plugin {
  return {
    name: "access-design:static-canvas-template",
    apply: "build",
    generateBundle: {
      order: "post",
      handler(_options, bundle) {
        const page = bundle["index.html"];
        const notices = bundle[noticesFileName];
        if (page?.type !== "asset" || notices?.type !== "asset") throw new Error("Vite did not write the Studio page and its notices.");
        const files = new Map<string, string>();
        for (const output of Object.values(bundle)) {
          if (output.type === "chunk") {
            if (output.imports.length > 0 || output.dynamicImports.length > 0) {
              throw new Error(`The static entry document needs one script, but ${output.fileName} imports other chunks.`);
            }
            files.set(output.fileName, output.code);
          } else if (output.fileName.endsWith(".css")) {
            files.set(output.fileName, String(output.source));
          }
        }
        this.emitFile({
          type: "asset",
          fileName: staticCanvasTemplateName,
          source: inlineEntryDocument(String(page.source), files, String(notices.source)),
        });
      },
    },
  };
}

// Studio is built once and served by the local process from dist/studio.
export default defineConfig({
  root: "src",
  base: "./",
  plugins: [react(), vendoredNotices(), staticCanvasTemplate()],
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    license: { fileName: noticesFileName },
  },
});
