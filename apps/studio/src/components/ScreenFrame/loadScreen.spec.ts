import { afterEach, expect, test, vi } from "vitest";
import { designResourceUrl } from "../../lib/designResourceUrl";
import { serveDesignFiles } from "../../test/designFiles";
import { loadScreen } from "./loadScreen";

afterEach(() => vi.unstubAllGlobals());

const versions = (_path: string): number => 0;

test("screens that link and import the same stylesheet request it once for each version", async () => {
  const files = serveDesignFiles({
    "screens/one.html": '<link rel="stylesheet" href="../shared/theme.css"><p>One</p>',
    "screens/two.html": '<link rel="stylesheet" href="../shared/theme.css"><p>Two</p>',
    "shared/theme.css": '@import url("tokens.css"); p { color: red; }',
    "shared/tokens.css": "p { margin: 0; }",
  });
  const load = (path: string, versionOf = versions) => loadScreen(designResourceUrl(path), path, versionOf, new AbortController().signal);
  await Promise.all([load("screens/one.html"), load("screens/two.html")]);
  expect(files.requested().filter((request) => request.startsWith("shared/"))).toEqual(["shared/theme.css?ad-v=0", "shared/tokens.css?ad-v=0"]);
  await load("screens/one.html", (path) => (path === "shared/theme.css" ? 1 : 0));
  expect(files.requested().filter((request) => request.startsWith("shared/"))).toEqual(["shared/theme.css?ad-v=0", "shared/tokens.css?ad-v=0", "shared/theme.css?ad-v=1"]);
});

test("a load whose signal is aborted does not start", async () => {
  const files = serveDesignFiles({ "screens/three.html": "<p>Three</p>" });
  const controller = new AbortController();
  controller.abort(new Error("stopped"));
  await expect(loadScreen(designResourceUrl("screens/three.html"), "screens/three.html", versions, controller.signal)).rejects.toThrow("stopped");
  expect(files.requested()).toEqual([]);
});
