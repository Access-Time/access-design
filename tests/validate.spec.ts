import { chmod, mkdir, symlink, writeFile } from "node:fs/promises";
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

test("reports missing resources in linked, imported, and embedded CSS relative to each stylesheet", async () => {
  const sharedScreen = (title: string): string =>
    screenHtml({
      title,
      css: `@import "../shared/base.css"; .hero { background: url(../assets/missing-hero.png); }`,
    }).replace("</head>", `  <link rel="stylesheet" href="../shared/theme.css">\n</head>`);
  const result = await validate({
    "screens/a.html": sharedScreen("A"),
    "screens/b.html": sharedScreen("B"),
    "shared/theme.css": `@charset "utf-8";
@layer base, theme;
@import url("fonts.css") layer(base);
@namespace svg url(http://www.w3.org/2000/svg);
.card { background-image: image-set("../assets/card.png" 1x, url(../assets/card@2x.png) 2x); }
.icon { mask: url(#mask); cursor: url("../assets/cursor.svg"), auto; }
.remote { background: url(https://example.com/x.png); }
@import "ignored-after-rules.css";
`,
    "shared/fonts.css": `@import "./missing-nested.css";
@font-face { font-family: Brand; src: url(../fonts/brand.woff2) format("woff2"), url(../fonts/brand.woff) format("woff"); }
`,
    "shared/base.css": "body { margin: 0; }",
    "fonts/brand.woff2": "font",
    "assets/card.png": "png",
    "assets/cursor.svg": "<svg xmlns='http://www.w3.org/2000/svg'/>",
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout.split("\n").filter((line) => line.includes(" error "))).toEqual([
    `screens/a.html:6:60: error missing-resource: The url() reference "../assets/missing-hero.png" resolves to assets/missing-hero.png, which does not exist.`,
    `screens/b.html:6:60: error missing-resource: The url() reference "../assets/missing-hero.png" resolves to assets/missing-hero.png, which does not exist.`,
    `shared/fonts.css:1:9: error missing-resource: The @import reference "./missing-nested.css" resolves to shared/missing-nested.css, which does not exist.`,
    `shared/fonts.css:2:82: error missing-resource: The url() reference "../fonts/brand.woff" resolves to fonts/brand.woff, which does not exist.`,
    `shared/theme.css:5:62: error missing-resource: The url() reference "../assets/card@2x.png" resolves to assets/card@2x.png, which does not exist.`,
  ]);
  expect(result.stdout).toContain("Checked 2 screens and 3 stylesheets in .design: 5 errors, 0 warnings.");
});

test("reports references that leave the design folder or differ in letter case", async () => {
  const folder = await createDesignFolder({
    "assets/Logo.svg": "<svg xmlns='http://www.w3.org/2000/svg'/>",
    "screens/home.html": screenHtml({
      title: "Home",
      body: [
        `<img src="../assets/logo.svg" alt="">`,
        `<img src="/assets/Logo.svg" alt="">`,
        `<img src="../../outside.png" alt="">`,
        `<img src="../linked/secret.png" alt="">`,
        `<img src="../assets/" alt="">`,
      ].join("\n"),
    }),
  });
  try {
    await writeFile(path.join(folder.projectDir, "outside.png"), "png");
    await writeFile(path.join(folder.projectDir, "secret.png"), "png");
    await mkdir(path.join(folder.designDir, "linked"));
    await symlink(path.join(folder.projectDir, "secret.png"), path.join(folder.designDir, "linked", "secret.png"));
    const before = await snapshotTree(folder.projectDir);

    const result = await runCli(["validate", ".design"], folder.projectDir);

    expect(await snapshotTree(folder.projectDir)).toEqual(before);
    expect(result.exitCode).toBe(1);
    expect(result.stdout.split("\n").filter((line) => line.includes(" error "))).toEqual([
      `screens/home.html:7:12: error resource-case-mismatch: The <img src> reference "../assets/logo.svg" resolves to assets/logo.svg, but the file is named assets/Logo.svg. Match the letter case exactly, or the reference breaks on case-sensitive file systems.`,
      `screens/home.html:8:6: error reference-outside-design-folder: The <img src> reference "/assets/Logo.svg" starts with "/", so it resolves against the viewer's server root, not the design folder. Use a path relative to this file.`,
      `screens/home.html:9:6: error reference-outside-design-folder: The <img src> reference "../../outside.png" resolves outside the design folder, which the viewer cannot serve. Move the file into the design folder and use a relative path.`,
      `screens/home.html:10:6: error reference-outside-design-folder: The <img src> reference "../linked/secret.png" resolves to linked/secret.png, a link to a file outside the design folder, which the viewer cannot serve. Copy the file into the design folder.`,
      `screens/home.html:11:6: error missing-resource: The <img src> reference "../assets/" resolves to assets/, which is a folder, not a file.`,
    ]);
  } finally {
    await folder.dispose();
  }
});

test("reports definitely invalid screen root sizes and warns about viewport-relative ones", async () => {
  const result = await validate({
    "screens/invalid.html": screenHtml({
      title: "Invalid",
      htmlAttributes: `style="height: 844pxx"`,
      css: [
        "body { width: 390; }",
        "html { height: -844px; }",
        ":root { width: 390 px; }",
        "body.mobile { height: full; }",
      ].join("\n"),
      body: "<p>Content</p>",
    }),
    "screens/valid.html": screenHtml({
      title: "Valid",
      css: [
        "body { width: calc-size(auto, size); height: var(--h); }",
        "html { width: 0; height: 50%; }",
        ":root { width: fit-content; height: -webkit-fill-available; }",
        "body { width: inherit; height: 844PX !important; }",
        ".card { width: 390; } body .card { height: tall; }",
        "@media (min-width: 1px) { body { width: 390px; height: 52.75rem; } }",
      ].join("\n"),
    }),
    "screens/viewport.html": screenHtml({
      title: "Viewport",
      css: "body { height: 100vh; } html { width: calc(100dvw - 2rem); min-height: 100vh; }",
    }),
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout.split("\n").filter((line) => / (error|warning) /.test(line))).toEqual([
    `screens/invalid.html:2:7: error invalid-css-size: The screen root height "844pxx" is not valid CSS, so the browser ignores it. "pxx" is not a CSS length unit.`,
    `screens/invalid.html:6:17: error invalid-css-size: The screen root width "390" is not valid CSS, so the browser ignores it. A nonzero length needs a unit, such as "390px".`,
    `screens/invalid.html:7:8: error invalid-css-size: The screen root height "-844px" is not valid CSS, so the browser ignores it. A size cannot be negative.`,
    `screens/invalid.html:8:9: error invalid-css-size: The screen root width "390 px" is not valid CSS, so the browser ignores it. A size takes one value; write the number and unit together, such as "390px".`,
    `screens/invalid.html:9:15: error invalid-css-size: The screen root height "full" is not valid CSS, so the browser ignores it. "full" is not a size keyword. Use a length, such as "390px".`,
    `screens/viewport.html:6:17: warning viewport-relative-css-size: The screen root height "100vh" uses viewport or container units. In the viewer they resolve against the viewer window, not the screen. Use a fixed length or access-design-height metadata, and check the screen in the viewer.`,
    `screens/viewport.html:6:41: warning viewport-relative-css-size: The screen root width "calc(100dvw - 2rem)" uses viewport or container units. In the viewer they resolve against the viewer window, not the screen. Use a fixed length or access-design-width metadata, and check the screen in the viewer.`,
  ]);
  expect(result.stdout).toContain("Checked 3 screens and 0 stylesheets in .design: 5 errors, 2 warnings.");
});

test("passes with warnings only", async () => {
  const result = await validate({
    "screens/viewport.html": screenHtml({ title: "Viewport", css: "body { height: 100vh; }" }),
  });

  expect(result.exitCode).toBe(0);
  expect(result.stdout).toContain("Checked 1 screen and 0 stylesheets in .design: 0 errors, 1 warning.");
});

test("warns when a screen has no doctype and would render in quirks mode on its own", async () => {
  const result = await validate({
    "screens/quirks.html": "<html><head><title>Quirks</title></head><body><p>Hi</p></body></html>",
  });

  expect(result.exitCode).toBe(0);
  expect(result.stdout).toContain(
    `screens/quirks.html:1:1: warning quirks-mode: The screen has no <!doctype html>, so it renders in quirks mode when opened on its own but in standards mode in the viewer. Start the file with <!doctype html>.`,
  );
});

test("reports files that cannot be read", async () => {
  test.skip(process.getuid?.() === 0, "Permission checks do not apply to the root user.");
  const folder = await createDesignFolder({
    "screens/locked.html": screenHtml({ title: "Locked" }),
    "screens/open.html": screenHtml({ title: "Open", meta: [widthTag("wide")] }),
  });
  const locked = path.join(folder.designDir, "screens", "locked.html");
  try {
    await chmod(locked, 0o000);
    const result = await runCli(["validate", ".design"], folder.projectDir);

    expect(result.exitCode).toBe(1);
    expect(result.stdout).toContain(
      "screens/locked.html: error unreadable-path: The file cannot be read (EACCES). Check its permissions.",
    );
    expect(result.stdout).toContain("screens/open.html:6:3: error invalid-dimension-metadata:");
  } finally {
    await chmod(locked, 0o644);
    await folder.dispose();
  }
});

test("reports command usage errors with exit code 2", async () => {
  const extra = await validate({ "screens/a.html": screenHtml() }, ["validate", ".design", "other"]);
  expect(extra.exitCode).toBe(2);
  expect(extra.stderr).toContain("Give one design folder only.");

  const unknown = await validate({ "screens/a.html": screenHtml() }, ["validate", "--fix"]);
  expect(unknown.exitCode).toBe(2);
  expect(unknown.stderr).toContain("access-design validate [design-folder]");

  const file = await validate({ "screens/a.html": screenHtml() }, ["validate", ".design/screens/a.html"]);
  expect(file.exitCode).toBe(2);
  expect(file.stderr).toContain("The design folder path is not a folder:");
});

test("reads <noscript> content as the viewer's DOMParser does", async () => {
  const result = await validate({
    "screens/home.html": `<!doctype html>
<html><head><title>Home</title><noscript><link rel="stylesheet" href="../missing.css"></noscript></head>
<body><noscript><img src="../removed.png" alt=""></noscript></body></html>`,
  });

  expect(result.exitCode).toBe(1);
  expect(result.stdout.split("\n").filter((line) => line.includes(" error "))).toEqual([
    `screens/home.html:2:65: error missing-resource: The <link href> reference "../missing.css" resolves to missing.css, which does not exist.`,
  ]);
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
