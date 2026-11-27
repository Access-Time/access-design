import { readFile } from "node:fs/promises";
import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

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
        const lucide = await readFile(new URL("src/viewer/components/LucideIcon/LICENSE", import.meta.url), "utf8");
        notices.source = `${String(notices.source)}\n## Lucide icon shapes (ISC), vendored in the viewer\n\n${lucide.trim()}\n`;
      },
    },
  };
}

// The viewer is built once and served by the local process from dist/viewer.
export default defineConfig({
  root: "src/viewer",
  base: "./",
  plugins: [react(), vendoredNotices()],
  build: {
    outDir: "../../dist/viewer",
    emptyOutDir: true,
    license: { fileName: noticesFileName },
  },
});
