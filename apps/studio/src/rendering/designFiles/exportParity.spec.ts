import { afterEach, expect, test, vi } from "vitest";
import { commands } from "vitest/browser";
import type { EmbeddedDesignFolder } from "../../../vitest.config";
import { prepareScreen } from "../prepareScreen";
import { embeddedDesignFiles } from "./embeddedDesignFiles";

declare module "vitest/browser" {
  interface BrowserCommands {
    embedDesignFolder(designDir: string): Promise<EmbeddedDesignFolder>;
  }
}

const mountedScreens: { remove(): void }[] = [];
afterEach(() => {
  for (const mounted of mountedScreens.splice(0)) mounted.remove();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

// The parity fixture uses each kind of reference that a screen can load. The
// example is the design folder that the agent skill ships.
test.each([
  ["the parity fixture", "src/test/exportParityDesign"],
  ["the skill example", "../../skills/access-design/example/.design"],
])("Studio finds every file that the screens of %s use in the files that the CLI exports", async (_name, designDir) => {
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const { data, files } = await commands.embedDesignFolder(designDir);
  expect(data.screens.length).toBeGreaterThan(1);
  const designFiles = embeddedDesignFiles(files);
  for (const screen of data.screens) {
    const prepared = await prepareScreen(screen.path, designFiles);
    expect(prepared.fileProblems, screen.path).toEqual([]);
    const host = document.createElement("div");
    document.body.append(host);
    mountedScreens.push(prepared.mount(host));
  }
  const notFound = warn.mock.calls.filter(([message]) => String(message).includes("could not find"));
  expect(notFound).toEqual([]);
});
