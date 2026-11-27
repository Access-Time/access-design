import { defineConfig, devices } from "@playwright/test";

// The packed-install test (`pnpm run test:package`). It packs the package,
// installs the file in a new npm consumer project outside this checkout, and
// drives the installed bin. It is separate from `pnpm test` because it runs
// `pnpm pack` and `npm install`, which take longer and may need the registry or cache.
export default defineConfig({
  testDir: "tests/package",
  fullyParallel: false,
  workers: 1,
  timeout: 60_000,
  forbidOnly: Boolean(process.env.CI),
  reporter: "list",
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"] } }],
});
