import { execFile } from "node:child_process";
import { cp, readFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";
import { expect, test } from "@playwright/test";
import { createDesignFolder, snapshotTree } from "./support/designFolder.js";
import { runCli, startCli, startStudio } from "./support/studioProcess.js";

// The shipped agent skill must not drift from the product. These tests read the
// skill as an agent would and check its commands, snippets, and example folder
// against the built CLI and Studio.

const repoDir = fileURLToPath(new URL("..", import.meta.url));
const skillDir = path.join(repoDir, "skills", "access-design");
const exampleDir = path.join(skillDir, "example");
const exampleDesignDir = path.join(exampleDir, ".design");

/** The screens of the example folder, with the names and sizes Studio must show. */
const exampleScreens = [
  { path: "screens/library/components.html", name: "Components", size: "1200 × 800" },
  { path: "screens/sign-in/desktop.html", name: "Sign in · Desktop", size: "1440 × 900" },
  { path: "screens/sign-in/mobile.html", name: "Sign in · Mobile", size: "390 × 844" },
  { path: "screens/sign-in/reset-password/mobile.html", name: "Reset password · Mobile", size: "390 × 844" },
];

const commandPrefix = "npx --no access-design";

async function readSkill(): Promise<string> {
  return readFile(path.join(skillDir, "SKILL.md"), "utf8");
}

/** Every line of a fenced shell block that runs the Access Design CLI. */
function documentedCommands(skill: string): string[] {
  const commands: string[] = [];
  for (const block of skill.matchAll(/```(?:sh|bash|shell)\n([\s\S]*?)```/g)) {
    for (const line of (block[1] ?? "").split("\n")) {
      const command = line.replace(/\s+#.*$/, "").trim();
      if (/(^|\s)access-design(\s|$)/.test(command)) commands.push(command);
    }
  }
  return commands;
}

/** Code blocks introduced by a line that names an example file, such as "`example/.design/shared/theme.css`:". */
function exampleSnippets(skill: string): { file: string; text: string }[] {
  return [...skill.matchAll(/`(example\/[^`\n]+)`:\n\n```\w*\n([\s\S]*?)```/g)].map((match) => ({
    file: match[1] ?? "",
    text: match[2] ?? "",
  }));
}

test("has discovery frontmatter that Codex and Claude Code accept", async () => {
  const skill = await readSkill();
  const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(skill)?.[1];
  expect(frontmatter, "SKILL.md starts with YAML frontmatter").toBeDefined();
  const name = /^name: (.+)$/m.exec(frontmatter ?? "")?.[1];
  const description = /^description: (.+)$/m.exec(frontmatter ?? "")?.[1];

  // Agent Skills specification: lowercase letters, digits, and single hyphens,
  // at most 64 characters, equal to the folder name.
  expect(name).toBe("access-design");
  expect(name).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  expect(description?.length ?? 0).toBeGreaterThan(0);
  expect(description?.length ?? 0).toBeLessThanOrEqual(1024);
  expect(description).toMatch(/^Use when /);
  expect(description).not.toMatch(/[<>]/);
});

test("documents only the delivered command forms, and each one works on the example folder", async () => {
  const commands = documentedCommands(await readSkill());
  const validateCommands = commands.filter((command) => command.startsWith(`${commandPrefix} validate`));
  const buildCommands = commands.filter((command) => command.startsWith(`${commandPrefix} build`));
  const exportCommands = commands.filter((command) => command.startsWith(`${commandPrefix} export`));
  const serveCommands = commands.filter((command) =>
    !validateCommands.includes(command) && !buildCommands.includes(command) && !exportCommands.includes(command),
  );
  expect(validateCommands.length).toBeGreaterThan(0);
  expect(buildCommands.length).toBeGreaterThan(0);
  expect(exportCommands.length).toBeGreaterThan(0);
  expect(serveCommands.length).toBeGreaterThan(0);

  for (const command of commands) {
    // `npx --no` never downloads another package of the same name from the registry.
    expect(command, "commands run the project's installed package").toMatch(new RegExp(`^${commandPrefix}( |$)`));
  }

  const before = await snapshotTree(exampleDir);
  for (const command of validateCommands) {
    const args = command.slice(commandPrefix.length).trim().split(/\s+/);
    expect(args).toHaveLength(2);
    const result = await runCli(args, exampleDir);
    expect(result.exitCode, `${command}\n${result.stdout}${result.stderr}`).toBe(0);
  }
  for (const command of serveCommands) {
    const args = command.slice(commandPrefix.length).trim().split(/\s+/).filter(Boolean);
    // The serve form: run, an optional design folder, then an optional --port <number>.
    expect(args.join(" ")).toMatch(/^run( \.design)?( --port \d+)?$/);
    // Use an OS-selected port so documentation checks can run concurrently.
    const portIndex = args.indexOf("--port");
    if (portIndex >= 0) args[portIndex + 1] = "0";
    else args.push("--port", "0");
    const studio = await startCli(args, exampleDir);
    try {
      expect((await fetch(studio.url)).status).toBe(200);
    } finally {
      await studio.stop();
    }
  }
  expect(await snapshotTree(exampleDir)).toEqual(before);

  // A build writes into the design folder, so it runs on a copy of the example.
  for (const command of buildCommands) {
    const args = command.slice(commandPrefix.length).trim().split(/\s+/);
    expect(args).toEqual(["build", ".design"]);
    const copy = await createDesignFolder({});
    try {
      await cp(exampleDesignDir, copy.designDir, { recursive: true });
      const copied = await snapshotTree(copy.designDir);
      const result = await runCli(args, copy.projectDir);
      expect(result.exitCode, `${command}\n${result.stdout}${result.stderr}`).toBe(0);
      const { "index.html": entry, ...rest } = await snapshotTree(copy.designDir);
      expect(entry).toBeDefined();
      expect(rest).toEqual(copied);
    } finally {
      await copy.dispose();
    }
  }

  for (const command of exportCommands) {
    const args = (command.slice(commandPrefix.length).match(/"[^"]*"|[^\s"]+/g) ?? [])
      .map((arg) => arg.replace(/^"|"$/g, ""));
    const outputFlag = args.indexOf("--output");
    expect(outputFlag).toBeGreaterThan(0);
    const output = args[outputFlag + 1] ?? "";
    expect(output).toMatch(/^[\w-]+\.html$/);
    const copy = await createDesignFolder({});
    try {
      await cp(exampleDesignDir, copy.designDir, { recursive: true });
      const copied = await snapshotTree(copy.designDir);
      const result = await runCli(args, copy.projectDir);
      expect(result.exitCode, `${command}\n${result.stdout}${result.stderr}`).toBe(0);
      expect(await readFile(path.join(copy.projectDir, output), "utf8")).toContain('"embeddedFiles"');
      expect(await snapshotTree(copy.designDir)).toEqual(copied);
    } finally {
      await copy.dispose();
    }
  }
});

test("shows example snippets exactly as they appear in the example folder", async () => {
  const snippets = exampleSnippets(await readSkill());
  expect(snippets.length).toBeGreaterThanOrEqual(3);
  for (const snippet of snippets) {
    const source = await readFile(path.join(skillDir, snippet.file), "utf8");
    expect(source, `${snippet.file} contains the snippet shown in SKILL.md`).toContain(snippet.text);
  }
});

test("the example folder validates without errors or warnings", async () => {
  const result = await runCli(["validate", ".design"], exampleDir);
  expect(result.stderr).toBe("");
  expect(result.exitCode).toBe(0);
  expect(result.stdout).toContain(`Checked ${exampleScreens.length} screens and 1 stylesheet in .design: 0 errors, 0 warnings.`);
});

test.describe("the example folder in Studio", () => {
  // Large enough to show the desktop example at 100% when it is focused.
  test.use({ viewport: { width: 1800, height: 1200 } });

  test("renders every screen with its name, size, shared font, and shared image", async ({ page }) => {
    const studio = await startStudio(exampleDesignDir, ["--port", "0"]);
    const failed: string[] = [];
    page.on("response", (response) => {
      if (response.status() >= 400) failed.push(`${response.status()} ${response.url()}`);
    });
    try {
      await page.goto(studio.url);
      const navigation = page.getByRole("navigation", { name: "Folder pages" });
      await expect(navigation.getByRole("button", { name: "Sign in, 3 screens" })).toBeVisible();
      await expect(navigation.getByRole("button", { name: "Reset password, 1 screen" })).toBeVisible();
      await expect(navigation.getByRole("button", { name: "Library, 1 screen" })).toBeVisible();

      // Studio shows one page at a time: Library first, then Sign in with its nested page.
      const pages = [
        { row: "Library, 1 screen", screens: exampleScreens.filter((screen) => screen.path.startsWith("screens/library/")) },
        { row: "Sign in, 3 screens", screens: exampleScreens.filter((screen) => screen.path.startsWith("screens/sign-in/")) },
      ];
      for (const shown of pages) {
        await navigation.getByRole("button", { name: shown.row }).click();
        await expect(page.locator("[data-ad-screen]")).toHaveCount(shown.screens.length);
        for (const screen of shown.screens) {
          const frame = page.getByRole("figure", { name: screen.name, exact: true });
          await expect(frame.locator("figcaption")).toHaveText(`${screen.name}${screen.size}`);
          await expect(frame.locator(`[data-ad-screen="${screen.path}"]`)).toBeVisible();
          await expect(frame.getByRole("list", { name: "Screen diagnostics" })).toHaveCount(0);
        }

        await page.evaluate(() => document.fonts.ready);
        const brandFont = await page.evaluate(() =>
          [...document.fonts].some((face) => face.family.replace(/"/g, "") === "Pacifico" && face.status === "loaded"),
        );
        expect(brandFont, "the shared @font-face loads").toBe(true);

        const logos = page.locator('[data-ad-screen] img[src*="shared/images/logo.svg"]');
        await expect(logos).toHaveCount(shown.screens.length);
        for (const logo of await logos.all()) {
          await expect.poll(() => logo.evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)).toBe(true);
        }
      }
      expect(pages.flatMap((shown) => shown.screens)).toHaveLength(exampleScreens.length);
      expect(failed).toEqual([]);
    } finally {
      await studio.stop();
    }
  });

  test("opens the documented example link on its page and screen", async ({ page }) => {
    const links = /^## Links\n([\s\S]*?)(?=^## |(?![\s\S]))/m.exec(await readSkill())?.[1] ?? "";
    const link = /http:\/\/127\.0\.0\.1:4317\/(#page=[^\s`]+)/.exec(links);
    expect(link, "the Links section shows a run link for the example folder").not.toBeNull();
    const hash = link?.[1] ?? "";
    expect(hash).toBe("#page=sign-in/reset-password&screen=screens/sign-in/reset-password/mobile.html");

    const studio = await startStudio(exampleDesignDir, ["--port", "0"]);
    try {
      await page.goto(`${studio.url}${hash}`);
      const frame = page.getByRole("figure", { name: "Reset password · Mobile", exact: true });
      await expect(frame.locator('[data-ad-screen="screens/sign-in/reset-password/mobile.html"]')).toBeVisible();
      // Studio rewrites a link that names something it cannot show, so an unchanged URL proves the link works.
      await expect(page).toHaveURL(`${studio.url}${hash}`);
    } finally {
      await studio.stop();
    }
  });
});

test("ships the skill and its example folder in the package", async () => {
  const { stdout } = await promisify(execFile)("pnpm", ["pack", "--dry-run", "--json", "--config.ignore-scripts=true"], { cwd: repoDir });
  const packed = JSON.parse(stdout) as { files: { path: string }[] };
  const files = new Set(packed.files.map((file) => file.path));
  expect(files).toContain("skills/access-design/SKILL.md");
  for (const screen of exampleScreens) expect(files).toContain(`skills/access-design/example/.design/${screen.path}`);
  expect(files).toContain("skills/access-design/example/.design/shared/theme.css");
  expect(files).toContain("skills/access-design/example/.design/shared/fonts/pacifico-latin-400-normal.woff2");
  expect(files).toContain("skills/access-design/example/.design/shared/images/logo.svg");
});
