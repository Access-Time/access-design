import { defineConfig, devices } from "@playwright/test";

// The packed-install test (`npm run test:package`). It packs the package,
// installs the file in a new consumer project outside this checkout, and drives
// the installed bin. It is separate from `npm test` because it runs `npm pack`
// and `npm install`, which take longer and may need the npm registry or cache.
export default defineConfig({
  testDir: "tests/package",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
