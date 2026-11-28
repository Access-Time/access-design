import { defineConfig, devices } from "@playwright/test";

// Tests drive the built package: `pnpm test` builds first, then each test starts
// the real CLI against a disposable design folder.
export default defineConfig({
  testDir: "tests",
  // The packed-install test and the large-folder test have their own commands:
  // `pnpm run test:package` and `pnpm run test:large`.
  testIgnore: ["package/**", "largeFolder.spec.ts"],
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
