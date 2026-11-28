import { defineConfig, devices } from "@playwright/test";

// The large-folder test (`pnpm run test:large`). It builds a design folder of
// 240 screens (`ACCESS_DESIGN_LARGE_SCREENS` changes the count) and records
// timings. It is separate from `pnpm test` and runs on one worker, so other
// tests do not share the machine while it measures.
export default defineConfig({
  testDir: "tests",
  testMatch: "largeFolder.spec.ts",
  fullyParallel: false,
  workers: 1,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
