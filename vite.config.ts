import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The viewer is built once and served by the local process from dist/viewer.
export default defineConfig({
  root: "src/viewer",
  base: "./",
  plugins: [react()],
  build: {
    outDir: "../../dist/viewer",
    emptyOutDir: true,
  },
});
