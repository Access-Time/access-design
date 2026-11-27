import { mkdir } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { createDesignFolder, snapshotTree, type DesignFiles } from "./support/designFolder.js";
import { heightTag, screenHtml, widthTag } from "./support/screenSources.js";
import { runCli, type CliResult } from "./support/viewerProcess.js";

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

test("accepts a valid folder without a workspace file, with partial metadata and unresolvable CSS", async () => {
  const result = await validate({
    "screens/booking/mobile.html": screenHtml({
      title: "Choose a space · Mobile",
      meta: [widthTag("390"), heightTag("844")],
    }),
    "screens/booking/desktop.html": screenHtml({ title: "Choose a space", meta: [widthTag("1440")] }),
    "screens/library/foundations.html": screenHtml({
      css: "body { width: var(--screen-width); height: calc(100% - 2rem); } html { width: auto; height: 50%; }",
    }),
    "screens/standalone.html": screenHtml({ title: "No metadata" }),
  });

  expect(result.stderr).toBe("");
  expect(result.exitCode).toBe(0);
  expect(result.stdout).toContain("Checked 4 screens and 0 stylesheets in .design: 0 errors, 0 warnings.");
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

test("reports a design folder without a screens folder", async () => {
  const result = await validate({ "home.html": screenHtml({ title: "Home" }) });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toContain(
    "screens: error missing-screens-folder: The design folder has no screens folder. Put HTML screens in screens/ inside the design folder.",
  );
  expect(result.stdout).toContain("Checked 0 screens and 0 stylesheets in .design: 1 error, 0 warnings.");
});

test("reports a screens path that is a file", async () => {
  const result = await validate({ screens: "not a folder" });

  expect(result.exitCode).toBe(1);
  expect(result.stdout).toContain("screens: error missing-screens-folder: screens is a file, not a folder.");
});

test("reports missing local resources that a screen's HTML loads", async () => {
  const result = await validate({
    "assets/my logo.svg": "<svg xmlns='http://www.w3.org/2000/svg'/>",
    "assets/icons.svg": "<svg xmlns='http://www.w3.org/2000/svg'/>",
    "assets/photo.png": "png",
    "screens/booking/home.html": `<!doctype html>
<html>
<head>
  <title>Home</title>
  <link rel="stylesheet" href="../../shared/missing.css">
  <link rel="icon" href="../../favicon-missing.ico">
  <script src="../../missing.js"></script>
</head>
<body>
  <img src="../../assets/my%20logo.svg?v=2#mark" alt="">
  <img src="../../assets/lost.png" alt="">
  <img srcset="../../assets/photo.png 1x, ../../assets/photo@2x.png 2x" alt="">
  <picture><source srcset="../../assets/wide.webp"><img src="https://example.com/x.png" alt=""></picture>
  <video poster="../../assets/poster.jpg"><source src="clip.mp4"></video>
  <div style="background-image: url('../../assets/texture.png')"></div>
  <svg><image href="../../assets/chart.png"/><use href="../../assets/icons.svg#star"/><use href="#local"/></svg>
  <a href="./next-screen.html">Next</a>
  <img src="data:image/png;base64,AAAA" alt="">
  <template><img src="../../assets/in-template.png" alt=""></template>
</body>
</html>
`,
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout.split("\n").filter((line) => line.includes(" error "))).toEqual([
    `screens/booking/home.html:5:26: error missing-resource: The <link href> reference "../../shared/missing.css" resolves to shared/missing.css, which does not exist.`,
    `screens/booking/home.html:11:8: error missing-resource: The <img src> reference "../../assets/lost.png" resolves to assets/lost.png, which does not exist.`,
    `screens/booking/home.html:12:8: error missing-resource: The <img srcset> reference "../../assets/photo@2x.png" resolves to assets/photo@2x.png, which does not exist.`,
    `screens/booking/home.html:13:20: error missing-resource: The <source srcset> reference "../../assets/wide.webp" resolves to assets/wide.webp, which does not exist.`,
    `screens/booking/home.html:14:10: error missing-resource: The <video poster> reference "../../assets/poster.jpg" resolves to assets/poster.jpg, which does not exist.`,
    `screens/booking/home.html:14:51: error missing-resource: The <source src> reference "clip.mp4" resolves to screens/booking/clip.mp4, which does not exist.`,
    `screens/booking/home.html:15:8: error missing-resource: The style attribute url() reference "../../assets/texture.png" resolves to assets/texture.png, which does not exist.`,
    `screens/booking/home.html:16:15: error missing-resource: The <image href> reference "../../assets/chart.png" resolves to assets/chart.png, which does not exist.`,
  ]);
  expect(result.stdout).toContain("Checked 1 screen and 0 stylesheets in .design: 8 errors, 0 warnings.");
});

test("accepts an empty screens folder and empty page folders, and defaults to ./.design", async () => {
  const folder = await createDesignFolder({ "shared/theme.css": "body { margin: 0; }" });
  try {
    await mkdir(path.join(folder.designDir, "screens", "booking", "empty"), { recursive: true });
    const result = await runCli(["validate"], folder.projectDir);

    expect(result.exitCode).toBe(0);
    expect(result.stdout).toContain("Checked 0 screens and 0 stylesheets in .design: 0 errors, 0 warnings.");
  } finally {
    await folder.dispose();
  }
});
