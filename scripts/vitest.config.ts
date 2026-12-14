import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["*.spec.ts"],
    environment: "node",
    // The git specs start real git processes and pushes. Under the load of several
    // checkouts at once, they can pass the 5 s default and fail falsely.
    testTimeout: 30_000,
    hookTimeout: 30_000,
  },
});
