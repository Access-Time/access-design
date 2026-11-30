import { defineConfig } from "vite";

// Bundle the private workspace dependency into the CLI. Consumers install one
// package; Commander and the HTML/CSS parsers stay external runtime dependencies.
export default defineConfig({
  ssr: { noExternal: ["@access-design/shared"] },
  build: {
    ssr: "src/main.ts",
    target: "node22",
    outDir: "dist",
    emptyOutDir: true,
    minify: false,
    rollupOptions: {
      output: { entryFileNames: "main.js", chunkFileNames: "[name].js" },
    },
  },
});
