import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { designResourceUrl } from "../../lib/designResourceUrl";
import { serveDesignFiles } from "../../test/designFiles";
import { prepareScreen } from "../prepareScreen";
import { servedDesignFiles } from "./servedDesignFiles";

beforeEach(() => { vi.spyOn(console, "warn").mockImplementation(() => {}); });
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const href = (path: string) => designResourceUrl(path).href;
const noVersions = (): number => 0;

test("serves each design file from the folder of the entry document", () => {
  expect(servedDesignFiles(noVersions).urlOf("screens/a #.html").href).toBe(href("screens/a #.html"));
});

test("versions the URL of each design file that a screen uses, and records it, also when it is missing", async () => {
  const versions: Record<string, number> = { "shared/theme.css": 4, "assets/logo.png": 7 };
  const served = serveDesignFiles({
    "screens/home.html": `<link rel="stylesheet" href="../shared/theme.css"><link rel="stylesheet" href="../shared/missing.css">
      <img id="logo" src="../assets/logo.png" srcset="../assets/logo-2x.png 2x"><img id="remote" src="https://example.com/remote.png">`,
    "shared/theme.css": '@import url("fonts.css"); body { background: url("../assets/paper.png"); }',
    "shared/fonts.css": "p { margin: 0; }",
  });
  const prepared = await prepareScreen("screens/home.html", servedDesignFiles((path) => versions[path] ?? 0));
  // The screen source is never cached, so it needs no version.
  expect(served.requested()).toEqual(["screens/home.html", "shared/theme.css?ad-v=4", "shared/missing.css?ad-v=0", "shared/fonts.css?ad-v=0"]);
  expect(prepared.dependencies).toEqual(new Set([
    "screens/home.html", "shared/theme.css", "shared/missing.css", "shared/fonts.css",
    "assets/paper.png", "assets/logo.png", "assets/logo-2x.png",
  ]));
  expect(prepared.fileProblems).toEqual([]);

  const files = servedDesignFiles((path) => versions[path] ?? 0).readScreen("screens/home.html");
  expect(files.link(new URL(href("assets/logo.png")))).toBe(`${href("assets/logo.png")}?ad-v=7`);
  expect(files.link(new URL("https://example.com/remote.png"))).toBe("https://example.com/remote.png");
  expect([...files.dependencies]).toEqual(["screens/home.html", "assets/logo.png"]);
});

test("reads linked and imported stylesheets through the given reader, at their versioned URLs", async () => {
  serveDesignFiles({ "screens/home.html": '<link rel="stylesheet" href="../shared/theme.css">' });
  const styles: Record<string, string> = { "/shared/theme.css": '@import url("fonts.css"); p { color: red; }', "/shared/fonts.css": "p { margin: 0; }" };
  const read = vi.fn(async (url: URL) => styles[url.pathname]);
  await prepareScreen("screens/home.html", servedDesignFiles(() => 2, read));
  expect(read.mock.calls.map(([url]) => url.href)).toEqual([`${href("shared/theme.css")}?ad-v=2`, `${href("shared/fonts.css")}?ad-v=2`]);
});

test("screens that link and import the same stylesheet request it once for each version", async () => {
  let themeVersion = 0;
  const served = serveDesignFiles({
    "screens/one.html": '<link rel="stylesheet" href="../shared/theme.css"><p>One</p>',
    "screens/two.html": '<link rel="stylesheet" href="../shared/theme.css"><p>Two</p>',
    "shared/theme.css": '@import url("tokens.css"); p { color: red; }',
    "shared/tokens.css": "p { margin: 0; }",
  });
  const files = servedDesignFiles((path) => (path === "shared/theme.css" ? themeVersion : 0));
  await Promise.all([prepareScreen("screens/one.html", files), prepareScreen("screens/two.html", files)]);
  const stylesheets = () => served.requested().filter((request) => request.startsWith("shared/"));
  expect(stylesheets()).toEqual(["shared/theme.css?ad-v=0", "shared/tokens.css?ad-v=0"]);
  themeVersion = 1;
  await prepareScreen("screens/one.html", files);
  expect(stylesheets()).toEqual(["shared/theme.css?ad-v=0", "shared/tokens.css?ad-v=0", "shared/theme.css?ad-v=1"]);
});

test("rejects when the screen is missing, empty, or cannot be read, or one of its stylesheets cannot be read", async () => {
  serveDesignFiles({
    "screens/locked.html": { status: 500 },
    "screens/empty.html": " \n",
    "screens/home.html": '<link rel="stylesheet" href="theme.css">',
    "screens/theme.css": { status: 500 },
  });
  const prepare = (path: string) => prepareScreen(path, servedDesignFiles(noVersions));
  await expect(prepare("screens/locked.html")).rejects.toThrow("Could not load screens/locked.html.");
  await expect(prepare("screens/missing.html")).rejects.toThrow("Could not load screens/missing.html.");
  await expect(prepare("screens/empty.html")).rejects.toThrow("screens/empty.html is empty. It may still be being written.");
  await expect(prepare("screens/home.html")).rejects.toThrow("Could not load screens/theme.css.");
});
