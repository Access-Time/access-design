import { execFile } from "node:child_process";
import { cp, lstat, mkdir, mkdtemp, readdir, readFile, realpath, rm } from "node:fs/promises";
import { createServer, connect } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import { snapshotTree } from "../support/designFolder.js";
import { startOtherServer } from "../support/otherServer.js";
import { startStaticServer } from "../support/staticServer.js";
import { runCli, startStudio, type CliLaunch } from "../support/studioProcess.js";

// The packed-install acceptance test. It packs this checkout with `pnpm pack`,
// installs the package file into a new consumer project in the system temporary
// folder, and then uses only the installed package: its bin, its skill, and its
// documentation. Run it with `pnpm run test:package`. The consumer project uses
// npm, because consumers can use any package manager.
//
// Set ACCESS_DESIGN_TEST_NODE to a Node.js executable to run the installed CLI
// with that runtime instead of the one on PATH.

const repoDir = fileURLToPath(new URL("../..", import.meta.url));
const execFileAsync = promisify(execFile);

/** The example screens that the package ships, as Studio must show them. */
const exampleScreens = [
  { name: "Components", size: "1200 × 800" },
  { name: "Sign in · Desktop", size: "1440 × 900" },
  { name: "Sign in · Mobile", size: "390 × 844" },
  { name: "Reset password · Mobile", size: "390 × 844" },
];

/** The arguments to `skills` in the install command that SKILL.md gives. */
const skillInstallArgs = ["add", "./node_modules/@accesstime/access-design", "--agent", "claude-code", "codex", "--yes"];
const documentedSkillInstall = `npx --yes skills ${skillInstallArgs.join(" ")}`;

// The docs leave `skills` unpinned so that users get the current CLI. The test
// pins it so that a new `skills` release cannot change the release gate.
const skillsCliVersion = "1.9.1";

/** Named imports from node:fs that only read. Anything else could write to a design folder. */
const readOnlyFsImports = new Set(["open", "readFile", "readdir", "realpath", "stat", "lstat", "lstatSync", "readdirSync", "watch", "type FSWatcher"]);

/** Only the entry document writer may publish a build or export. */
const entryDocumentWriter = "cli/writeEntryDocument.js";
const entryDocumentWriterFsImports = new Set([...readOnlyFsImports, "writeFile", "rename", "rm", "link", "mkdtemp"]);

let workDir: string;
let consumerDir: string;
let installedDir: string;
let designDir: string;
let launch: CliLaunch;

/** The environment for the installed CLI and npx, with the chosen Node.js first on PATH. */
function cliEnvironment(): NodeJS.ProcessEnv {
  const node = process.env.ACCESS_DESIGN_TEST_NODE;
  if (!node) return { ...process.env };
  return { ...process.env, PATH: `${path.dirname(node)}${path.delimiter}${process.env.PATH ?? ""}` };
}

async function run(command: string, args: string[], cwd: string, env = process.env): Promise<string> {
  const { stdout } = await execFileAsync(command, args, { cwd, env, maxBuffer: 16 * 1024 * 1024 });
  return stdout;
}

/** Every file below `dir`, relative to it, with forward slashes. */
async function listFiles(dir: string): Promise<string[]> {
  const entries = await readdir(dir, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => path.relative(dir, path.join(entry.parentPath, entry.name)).split(path.sep).join("/"))
    .sort();
}

/** A port that was free a moment ago. */
async function freePort(): Promise<number> {
  const server = createServer();
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  await new Promise<void>((resolve) => server.close(() => resolve()));
  if (address === null || typeof address === "string") throw new Error("No TCP address.");
  return address.port;
}

/** Resolves true when something accepts connections on the loopback port. */
function accepts(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = connect({ port, host: "127.0.0.1" });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => resolve(false));
  });
}

test.beforeAll(async () => {
  test.setTimeout(300_000);
  workDir = await realpath(await mkdtemp(path.join(tmpdir(), "access-design-package-")));
  const packDir = path.join(workDir, "pack");
  consumerDir = path.join(workDir, "consumer");
  await mkdir(packDir);
  await mkdir(consumerDir);

  // `pnpm pack` builds first through the prepack script.
  await run("pnpm", ["pack", "--pack-destination", packDir], repoDir);
  const [tarball] = (await readdir(packDir)).filter((name) => name.endsWith(".tgz"));
  if (!tarball) throw new Error("pnpm pack made no package file.");

  await run("npm", ["init", "-y"], consumerDir);
  await run("npm", ["install", "--save-dev", "--no-audit", "--no-fund", "--prefer-offline", path.join(packDir, tarball)], consumerDir);
  installedDir = path.join(consumerDir, "node_modules", "@accesstime", "access-design");
  launch = { executable: path.join(consumerDir, "node_modules", ".bin", "access-design"), env: cliEnvironment() };

  // An existing design folder: a copy of the example that the package ships.
  designDir = path.join(consumerDir, ".design");
  await cp(path.join(installedDir, "skills", "access-design", "example", ".design"), designDir, { recursive: true });
});

test.afterAll(async () => {
  if (workDir) await rm(workDir, { recursive: true, force: true });
});

test("installs Studio, the CLI, the skill, and the documentation from the package file alone", async () => {
  expect(consumerDir.startsWith(repoDir)).toBe(false);
  expect((await lstat(installedDir)).isSymbolicLink(), "the package is copied, not linked to the checkout").toBe(false);
  expect(await realpath(launch.executable)).toBe(path.join(installedDir, "dist", "cli", "main.js"));

  const files = await listFiles(installedDir);
  for (const expected of [
    "package.json",
    "README.md",
    "dist/cli/main.js",
    `dist/${entryDocumentWriter}`,
    "media/canvas-all-pages.webp",
    "skills/access-design/SKILL.md",
    "skills/access-design/example/.design/screens/sign-in/mobile.html",
    "skills/access-design/example/.design/shared/fonts/OFL.txt",
  ]) {
    expect(files, expected).toContain(expected);
  }
  expect(files.filter((file) => /^(docs|src|tests|\.james|node_modules)\//.test(file))).toEqual([]);
  // The CLI is one entry and the writer chunk. A top-level await in the entry once split shared code into a third chunk.
  expect(files.filter((file) => file.startsWith("dist/cli/")).sort()).toEqual(["dist/cli/main.js", `dist/${entryDocumentWriter}`]);
  // Studio ships as the entry document template only, with no separate script or style files.
  expect(files.filter((file) => file.startsWith("dist/studio/")).sort()).toEqual(["dist/studio/THIRD-PARTY-LICENSES.md", "dist/studio/entry-document.html"]);
  expect(files.filter((file) => file.startsWith("dist/") && !/^dist\/(cli|studio)\//.test(file))).toEqual([]);

  // The prebuilt Studio bundles React and Lucide icon shapes. Their notices ship beside it.
  const notices = await readFile(path.join(installedDir, "dist", "studio", "THIRD-PARTY-LICENSES.md"), "utf8");
  for (const notice of ["## react - ", "## react-dom - ", "## scheduler - ", "Copyright (c) Meta Platforms", "Lucide Icons and Contributors"]) {
    expect(notices).toContain(notice);
  }

  // Nothing in the package points back at this checkout.
  for (const file of files) {
    const text = await readFile(path.join(installedDir, file), "latin1");
    expect(text.includes(repoDir), `${file} does not name the source checkout`).toBe(false);
  }

  // Studio is prebuilt; only Commander and the validators' parsers run in Node.js.
  const manifest = JSON.parse(await readFile(path.join(installedDir, "package.json"), "utf8")) as {
    dependencies?: Record<string, string>;
    engines?: { node?: string };
  };
  expect(Object.keys(manifest.dependencies ?? {}).sort()).toEqual(["commander", "css-tree", "parse5"]);

  // The runtime that runs the installed CLI meets the stated engines range.
  const minimum = /^>=(\d+)(?:\.(\d+))?(?:\.(\d+))?$/.exec(manifest.engines?.node ?? "");
  expect(minimum, "engines.node is a >= range").not.toBeNull();
  const version = (await run("node", ["--version"], consumerDir, launch.env)).trim();
  const actual = version.slice(1).split(".").map(Number);
  const required = [Number(minimum?.[1] ?? 0), Number(minimum?.[2] ?? 0), Number(minimum?.[3] ?? 0)];
  const compare = actual.map((part, index) => part - (required[index] ?? 0)).find((difference) => difference !== 0) ?? 0;
  expect(compare, `${version} satisfies ${manifest.engines?.node}`).toBeGreaterThanOrEqual(0);
  console.log(`PACKAGE_RUNTIME ${JSON.stringify({ node: version, engines: manifest.engines?.node, files: files.length })}`);
});

test("keeps every documentation link inside the installed package", async () => {
  const documents = (await listFiles(installedDir)).filter((file) => file.endsWith(".md"));
  expect(documents).toContain("README.md");
  for (const document of documents) {
    const text = await readFile(path.join(installedDir, document), "utf8");
    for (const match of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = match[1] ?? "";
      if (/^(https?:|mailto:|#)/.test(target)) continue;
      const resolved = path.resolve(path.dirname(path.join(installedDir, document)), decodeURI(target.split("#")[0] ?? ""));
      expect(resolved.startsWith(installedDir + path.sep), `${document} links to ${target} inside the package`).toBe(true);
      await expect(lstat(resolved), `${document} links to ${target}, which exists`).resolves.toBeTruthy();
    }
  }
});

test("installs the skill with the commands that the skill and the README give", async () => {
  const skill = await readFile(path.join(installedDir, "skills", "access-design", "SKILL.md"), "utf8");
  const readme = await readFile(path.join(installedDir, "README.md"), "utf8");
  const commands = [...skill.matchAll(/`(npx --yes skills add [^`]*)`/g)].map((match) => match[1] ?? "");
  expect(commands, "SKILL.md gives exactly the tested install command").toEqual([documentedSkillInstall]);
  // The README gives the interactive form (agents chosen at a prompt). The skill
  // adds `--agent ... --yes` so that an agent can run it without a prompt.
  expect(readme, "the README installs the skill from the same source").toContain("npx --yes skills add ./node_modules/@accesstime/access-design");
  // The skills CLI comes from the npm registry. DO_NOT_TRACK stops its install telemetry.
  await run("npx", ["--yes", `skills@${skillsCliVersion}`, ...skillInstallArgs], consumerDir, { ...launch.env, DO_NOT_TRACK: "1" });
  expect((await lstat(path.join(consumerDir, ".claude", "skills", "access-design"))).isSymbolicLink()).toBe(true);
  for (const agentFolder of [".claude", ".agents"]) {
    expect(await readFile(path.join(consumerDir, agentFolder, "skills", "access-design", "SKILL.md"), "utf8")).toBe(skill);
  }
});

test("validates the design folder with the documented npx command and leaves it unchanged", async () => {
  const before = await snapshotTree(designDir);
  const { stdout } = await execFileAsync("npx", ["--no", "access-design", "validate", ".design"], { cwd: consumerDir, env: launch.env });
  expect(stdout).toContain("Checked 4 screens and 1 stylesheet in .design: 0 errors, 0 warnings.");
  expect(await snapshotTree(designDir)).toEqual(before);
});

test("serves the design folder from the installed bin, read-only, in the browser", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 1800, height: 1200 });
  const before = await snapshotTree(designDir);
  const studio = await startStudio(designDir, [], launch);
  const failed: string[] = [];
  page.on("response", (response) => {
    if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`);
  });
  try {
    await page.goto(studio.url);
    // Studio shows one page at a time. Sign in comes last, so the hit test below finds its screen.
    const pages = [
      { row: "Library, 1 screen", screens: exampleScreens.slice(0, 1) },
      { row: "Sign in, 3 screens", screens: exampleScreens.slice(1) },
    ];
    for (const shown of pages) {
      await page.getByRole("navigation", { name: "Folder pages" }).getByRole("button", { name: shown.row, exact: true }).click();
      await expect(page.locator("[data-ad-screen]")).toHaveCount(shown.screens.length);
      for (const screen of shown.screens) {
        const frame = page.getByRole("figure", { name: screen.name, exact: true });
        await expect(frame.locator("figcaption")).toHaveText(`${screen.name}${screen.size}`);
        await expect(frame.getByRole("list", { name: "Screen diagnostics" })).toHaveCount(0);
      }
      await page.evaluate(() => document.fonts.ready);
      expect(
        await page.evaluate(() => [...document.fonts].some((face) => face.family.replace(/"/g, "") === "Pacifico" && face.status === "loaded")),
      ).toBe(true);
      const logos = page.locator('[data-ad-screen] img[src*="shared/images/logo.svg"]');
      await expect(logos).toHaveCount(shown.screens.length);
      for (const logo of await logos.all()) {
        await expect.poll(() => logo.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
      }
    }
    // Internal elements stay targetable in the installed Studio.
    const heading = page.locator('[data-ad-screen="screens/sign-in/mobile.html"] h1');
    const box = await heading.boundingBox();
    expect(box).not.toBeNull();
    const hit = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x ?? 0, y ?? 0)?.tagName,
      [(box?.x ?? 0) + (box?.width ?? 0) / 2, (box?.y ?? 0) + (box?.height ?? 0) / 2],
    );
    expect(hit).toBe("H1");
    await page.screenshot({ path: testInfo.outputPath("installed-studio.png") });
    expect(failed).toEqual([]);

    // The local process has no write routes.
    for (const route of ["", "index.html", "api/events", "screens/sign-in/mobile.html", "screens/new.html"]) {
      for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
        const response = await fetch(`${studio.url}${route}`, { method, body: method === "DELETE" ? undefined : "<p>changed</p>" });
        expect(response.status, `${method} /${route}`).toBe(405);
      }
    }
  } finally {
    expect(await studio.stop()).toBe(0);
  }
  expect(await snapshotTree(designDir)).toEqual(before);
});

test("builds the static canvas with the documented npx command and shows it from a static server", async ({ page }) => {
  // A project folder inside the consumer project, so npx finds the installed bin.
  const buildDir = path.join(consumerDir, "static-build");
  await cp(designDir, path.join(buildDir, ".design"), { recursive: true });
  const before = await snapshotTree(path.join(buildDir, ".design"));
  const { stdout } = await execFileAsync("npx", ["--no", "access-design", "build", ".design"], { cwd: buildDir, env: launch.env });
  expect(stdout).toContain(`Built ${path.join(buildDir, ".design", "index.html")} with 4 screens.`);
  const { "index.html": entry, ...rest } = await snapshotTree(path.join(buildDir, ".design"));
  expect(entry).toBeDefined();
  expect(rest).toEqual(before);

  const server = await startStaticServer(path.join(buildDir, ".design"), "/hosted/");
  const failed: string[] = [];
  page.on("response", (response) => {
    if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`);
  });
  try {
    await page.setViewportSize({ width: 1800, height: 1200 });
    await page.goto(server.url);
    // Studio shows one page at a time.
    const pages = [
      { row: "Library, 1 screen", screens: exampleScreens.slice(0, 1) },
      { row: "Sign in, 3 screens", screens: exampleScreens.slice(1) },
    ];
    for (const shown of pages) {
      await page.getByRole("navigation", { name: "Folder pages" }).getByRole("button", { name: shown.row, exact: true }).click();
      await expect(page.locator("[data-ad-screen]")).toHaveCount(shown.screens.length);
      for (const screen of shown.screens) {
        await expect(page.getByRole("figure", { name: screen.name, exact: true }).locator(":scope > figcaption")).toHaveText(`${screen.name}${screen.size}`);
      }
      const logos = page.locator('[data-ad-screen] img[src*="shared/images/logo.svg"]');
      await expect(logos).toHaveCount(shown.screens.length);
      for (const logo of await logos.all()) {
        await expect.poll(() => logo.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
      }
    }
    expect(failed).toEqual([]);
    expect(server.requests.filter((request) => !request.startsWith("/hosted/") || /^\/hosted\/(api|design)\//.test(request))).toEqual([]);
  } finally {
    await server.close();
  }
});

test("reports a busy port, stops, and restarts on the same port without disturbing another program", async () => {
  const other = await startOtherServer();
  try {
    const busy = await runCli([".design", "--port", String(other.port)], consumerDir, launch);
    expect(busy.exitCode).toBe(1);
    expect(busy.stderr).toContain(`Port ${other.port} is already in use.`);
    expect(busy.stderr).toContain("--port 0");
    expect(await (await fetch(`http://127.0.0.1:${other.port}/`)).text()).toBe("other program");

    const port = await freePort();
    const first = await startStudio(designDir, ["--port", String(port)], launch);
    expect(first.url).toBe(`http://127.0.0.1:${port}/`);
    expect((await fetch(first.url)).status).toBe(200);
    expect(await first.stop("SIGTERM")).toBe(0);
    expect(await accepts(port), "the port is released after shutdown").toBe(false);

    const second = await startStudio(designDir, ["--port", String(port)], launch);
    expect(second.url).toBe(`http://127.0.0.1:${port}/`);
    expect((await fetch(second.url)).status).toBe(200);
    expect(await second.stop("SIGINT")).toBe(0);

    expect(other.server.listening).toBe(true);
    expect(await (await fetch(`http://127.0.0.1:${other.port}/`)).text()).toBe("other program");
  } finally {
    await other.close();
  }
});

test("reports a missing design folder without creating it", async () => {
  const before = await readdir(consumerDir);
  const result = await runCli(["missing/.design", "--port", "0"], consumerDir, launch);
  expect(result.exitCode).toBe(1);
  expect(result.stderr).toContain(`Design folder not found: ${path.join(consumerDir, "missing", ".design")}`);
  expect(await readdir(consumerDir)).toEqual(before);
});

test("uses read-only named filesystem imports and read-mode open calls in bundled Node.js code, except the entry document writer", async () => {
  const nodeFiles = (await listFiles(path.join(installedDir, "dist"))).filter((file) => file.endsWith(".js") && !file.startsWith("studio/"));
  expect(nodeFiles).toContain(entryDocumentWriter);
  for (const file of nodeFiles) {
    const allowedFsImports = file === entryDocumentWriter ? entryDocumentWriterFsImports : readOnlyFsImports;
    const code = await readFile(path.join(installedDir, "dist", file), "utf8");
    expect(code, `${file} imports fs only by name`).not.toMatch(/import\s+(\*\s+as\s+)?\w+\s+from\s+["']node:fs/);
    for (const match of code.matchAll(/import\s*\{([^}]*)\}\s*from\s*["']node:fs(?:\/promises)?["']/g)) {
      for (const name of (match[1] ?? "").split(",").map((part) => part.trim()).filter(Boolean)) {
        expect(allowedFsImports.has(name), `${file} imports ${name} from node:fs`).toBe(true);
      }
    }
    for (const call of code.matchAll(/\bopen\(([^)]*)\)/g)) {
      expect(call[1], `${file} opens files for reading only`).toMatch(/,\s*["']r["']$/);
    }
  }
});
