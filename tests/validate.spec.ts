import { expect, test } from "@playwright/test";
import { createDesignFolder, snapshotTree, type DesignFiles } from "./support/designFolder.js";
import { heightTag, screenHtml, widthTag } from "./support/screenSources.js";
import { runCli, type CliResult } from "./support/studioProcess.js";

/** Runs `access-design validate .design` from the project folder and proves that no file changed. */
async function validate(files: DesignFiles, args: string[] = ["validate", ".design"]): Promise<CliResult> {
  const folder = await createDesignFolder(files);
  try {
    const before = await snapshotTree(folder.projectDir);
    const result = await runCli(args, folder.projectDir);
    expect(await snapshotTree(folder.projectDir)).toEqual(before);
    return result;
  } finally {
    await folder.dispose();
  }
}

test("validates the default design folder without changing files", async () => {
  const result = await validate({
    "screens/home.html": screenHtml({ title: "Home", meta: [widthTag("390"), heightTag("844")] }),
  }, ["validate"]);

  expect(result.stderr).toBe("");
  expect(result.exitCode).toBe(0);
  expect(result.stdout).toContain("Checked 1 screen and 0 stylesheets in .design: 0 errors, 0 warnings.");
});

test("reports invalid and duplicate dimension metadata with file positions", async () => {
  const result = await validate({
    "screens/booking/mobile.html": `<!doctype html>
<html>
<head>
  <title>Mobile</title>
  <meta name="access-design-width" content="390px">
  <meta name="Access-Design-Height" content="844">
  <meta name="access-design-height" content="844">
</head>
<body></body>
</html>
`,
    "screens/fine.html": screenHtml({ title: "Fine", meta: [widthTag("390")] }),
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout.split("\n").slice(0, 2)).toEqual([
    `screens/booking/mobile.html:5:3: error invalid-dimension-metadata: access-design-width has the value "390px". Use a positive number of CSS pixels without units, such as "1920".`,
    `screens/booking/mobile.html:6:3: error duplicate-dimension-metadata: access-design-height is declared 2 times. Keep exactly one access-design-height tag.`,
  ]);
  expect(result.stdout).toContain("Checked 2 screens and 0 stylesheets in .design: 2 errors, 0 warnings.");
});

test("reports a missing design folder as a usage error without creating it", async () => {
  const result = await validate({ "screens/a.html": screenHtml() }, ["validate", "missing/.design"]);

  expect(result.exitCode).toBe(2);
  expect(result.stdout).toBe("");
  expect(result.stderr).toContain("Design folder not found:");
});

test("passes with warnings only", async () => {
  const result = await validate({
    "screens/viewport.html": screenHtml({ title: "Viewport", css: "body { height: 100vh; }" }),
  });

  expect(result.exitCode).toBe(0);
  expect(result.stdout).toContain("Checked 1 screen and 0 stylesheets in .design: 0 errors, 1 warning.");
});

test("reports command usage errors with exit code 2", async () => {
  const extra = await validate({ "screens/a.html": screenHtml() }, ["validate", ".design", "other"]);
  expect(extra.exitCode).toBe(2);
  expect(extra.stderr).toContain("Give one design folder only.");

  const unknown = await validate({ "screens/a.html": screenHtml() }, ["validate", "--fix"]);
  expect(unknown.exitCode).toBe(2);
  expect(unknown.stderr).toMatch(/Usage: access-design validate .*\[design-folder\]/);

  const file = await validate({ "screens/a.html": screenHtml() }, ["validate", ".design/screens/a.html"]);
  expect(file.exitCode).toBe(2);
  expect(file.stderr).toContain("The design folder path is not a folder:");
});
