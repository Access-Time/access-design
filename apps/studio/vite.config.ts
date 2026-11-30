import { readFile } from "node:fs/promises";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";
import { entryDocumentTemplateName } from "@access-design/shared/entryDocument";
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
 * Replaces the Studio page, script, and stylesheet with the template of the
 * entry document: the Studio page with its script and stylesheet inside. The
 * CLI adds the design folder data to it, for `run` in memory and for `build`
 * in the design folder. Only the template and the notices remain.
 */
function entryDocumentTemplate(): Plugin {
  return {
    name: "access-design:entry-document-template",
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
              throw new Error(`The entry document needs one script, but ${output.fileName} imports other chunks.`);
            }
            files.set(output.fileName, output.code);
          } else if (output.fileName.endsWith(".css")) {
            files.set(output.fileName, String(output.source));
          }
        }
        const template = inlineEntryDocument(String(page.source), files, String(notices.source));
        for (const fileName of ["index.html", ...files.keys()]) delete bundle[fileName];
        this.emitFile({ type: "asset", fileName: entryDocumentTemplateName, source: template });
      },
    },
  };
}

// Studio is built once into dist/studio. The CLI reads the template from there.
export default defineConfig({
  root: "src",
  base: "./",
  plugins: [react(), vendoredNotices(), entryDocumentTemplate()],
  build: {
    outDir: "../dist",
    emptyOutDir: true,
    license: { fileName: noticesFileName },
  },
});
