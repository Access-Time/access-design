import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["convex/**/*.spec.ts"],
    environment: "edge-runtime",
    server: { deps: { inline: ["convex-test"] } },
  },
});
