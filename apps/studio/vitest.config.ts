import { playwright } from "@vitest/browser-playwright";
import { configDefaults, defineConfig } from "vitest/config";

// The rendering modules use the DOM and CSSOM (`@scope`, `CSSImportRule`, `adoptedStyleSheets`),
// and the screen frame module mounts screens through them, so their specs run in Chromium.
// Other specs run in Node.
const browserSpecs = [
  "src/rendering/**/*.spec.ts",
  "src/components/ScreenFrame/watchScreenFrame.spec.ts",
  "src/components/ScreenFrame/loadScreen.spec.ts",
];

export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: "node",
          include: ["src/**/*.spec.{ts,tsx}", "build/**/*.spec.ts"],
          exclude: [...configDefaults.exclude, ...browserSpecs],
          environment: "node",
        },
      },
      {
        test: {
          name: "browser",
          include: browserSpecs,
          browser: {
            enabled: true,
            provider: playwright(),
            headless: true,
            screenshotFailures: false,
            instances: [{ browser: "chromium" }],
          },
        },
      },
    ],
  },
});
