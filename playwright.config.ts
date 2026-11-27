import { defineConfig, devices } from "@playwright/test";

// Tests drive the built package: `npm test` builds first, then each test starts
// the real CLI against a disposable design folder.
export default defineConfig({
  testDir: "tests",
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
