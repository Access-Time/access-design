import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { createDesignFolder } from "./support/designFolder.js";
import { holdPort, startOtherServer } from "./support/otherServer.js";
import { screenFigure, screenHtml } from "./support/screenSources.js";
import { runCli, startCli, startStudio } from "./support/studioProcess.js";

test("reports a missing design folder without creating files", async () => {
  const projectDir = await mkdtemp(path.join(tmpdir(), "access-design-missing-"));
  try {
    const result = await runCli([".design", "--port", "0"], projectDir);

    expect(result.exitCode).not.toBe(0);
    expect(result.stderr).toContain("Design folder not found");
    expect(result.stderr).toContain(path.join(projectDir, ".design"));
    expect(await readdir(projectDir)).toEqual([]);
  } finally {
    await rm(projectDir, { recursive: true, force: true });
  }
});

test("reports a busy port without disturbing the process that holds it", async () => {
  const folder = await createDesignFolder({ "screens/empty.html": "<title>Empty</title>" });
  try {
    const first = await startStudio(folder.designDir);
    const port = new URL(first.url).port;

    const second = await runCli([folder.designDir, "--port", port], folder.projectDir);

    expect(second.exitCode).not.toBe(0);
    expect(second.stderr).toContain(`Port ${port} is already in use`);
    expect(second.stderr).toContain("--port");
    expect((await fetch(first.url)).status).toBe(200);
    expect(await first.stop()).toBe(0);
  } finally {
    await folder.dispose();
  }
});

// Another program on the same port, such as a development server. On macOS a
// listener on all interfaces does not stop a later 127.0.0.1 listener, which
// would then take that program's loopback connections.
for (const host of [undefined, "0.0.0.0", "127.0.0.1"]) {
  test(`reports a port that another program holds on ${host ?? "all interfaces"}, and leaves it serving`, async () => {
    const folder = await createDesignFolder({ "screens/empty.html": "<title>Empty</title>" });
    const other = await startOtherServer(host);
    try {
      const result = await runCli([folder.designDir, "--port", String(other.port)], folder.projectDir);

      expect(result.exitCode).toBe(1);
      expect(result.stderr).toContain(`Port ${other.port} is already in use`);
      expect(result.stderr).toContain("--port 0");
      expect(other.server.listening).toBe(true);
      expect(await (await fetch(`http://127.0.0.1:${other.port}/`)).text()).toBe("other program");
    } finally {
      await other.close();
      await folder.dispose();
    }
  });
}

test("without --port, moves past a busy default port and leaves the holder serving", async () => {
  const folder = await createDesignFolder({ "screens/empty.html": "<title>Empty</title>" });
  // Port 4317 may already be busy, for example with a Studio that a developer runs. That is also a busy default port.
  const holder = await holdPort(4317).catch(() => undefined);
  try {
    const studio = await startCli(["run", ".design"], folder.projectDir);
    try {
      const port = Number(new URL(studio.url).port);
      expect(port).toBeGreaterThan(4317);
      expect(studio.output()).toContain(`Port 4317 is already in use. Access Design uses port ${port}.`);
      expect((await fetch(studio.url)).status).toBe(200);
      if (holder) expect(await (await fetch("http://127.0.0.1:4317/")).text()).toBe("other program");
    } finally {
      expect(await studio.stop()).toBe(0);
    }
  } finally {
    await holder?.close();
    await folder.dispose();
  }
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  test(`stops on ${signal} while Studio follows live updates`, async ({ page }) => {
    const folder = await createDesignFolder({ "screens/live.html": "<title>Live</title><p>Live</p>" });
    try {
      const studio = await startStudio(folder.designDir);
      const connected = page.waitForResponse((response) => response.url().endsWith("/api/events"));
      await page.goto(studio.url);
      await connected;
      await expect(page.getByRole("figure", { name: "Live" })).toBeVisible();

      // The open change stream and the folder watcher must not keep the process alive.
      expect(await studio.stop(signal)).toBe(0);
    } finally {
      await folder.dispose();
    }
  });
}

test("serves an existing design folder on a loopback URL and stops cleanly", async () => {
  const folder = await createDesignFolder({ "screens/empty.html": "<title>Empty</title>" });
  try {
    const studio = await startStudio(folder.designDir);
    expect(studio.output()).toContain(folder.designDir);

    const response = await fetch(studio.url);
    expect(response.status).toBe(200);
    expect(await studio.stop()).toBe(0);
  } finally {
    await folder.dispose();
  }
});

test("the run command serves the live canvas and shows saved changes without a build", async ({ page }) => {
  const folder = await createDesignFolder({ "screens/home.html": screenHtml({ title: "Home" }) });
  const studio = await startCli(["run", ".design", "--port", "0"], folder.projectDir);
  try {
    expect(studio.output()).toContain(folder.designDir);
    await page.goto(studio.url);
    await expect(screenFigure(page, "Home")).toBeVisible();
    await writeFile(path.join(folder.designDir, "screens/home.html"), screenHtml({ title: "Home, edited" }));
    await expect(screenFigure(page, "Home, edited")).toBeVisible();
    // Running the live canvas writes no entry document.
    expect(await readdir(folder.designDir)).toEqual(["screens"]);
  } finally {
    await studio.stop();
    await folder.dispose();
  }
});

test("the build command exits after it writes the entry document, without serving", async () => {
  const folder = await createDesignFolder({ "screens/home.html": screenHtml({ title: "Home" }) });
  try {
    const result = await runCli(["build"], folder.projectDir);
    expect(result.exitCode).toBe(0);
    // The temporary folder can be reached through a link, so match the end of the path.
    expect(result.stdout).toMatch(/^Built \/.*\/\.design\/index\.html with 1 screen\.$/m);
    expect(result.stdout).not.toMatch(/http:\/\//);
    expect((await readdir(folder.designDir)).sort()).toEqual(["index.html", "screens"]);
  } finally {
    await folder.dispose();
  }
});

test("the build command reports a missing design folder without creating files", async () => {
  const projectDir = await mkdtemp(path.join(tmpdir(), "access-design-build-missing-"));
  try {
    const result = await runCli(["build"], projectDir);
    expect(result.exitCode).toBe(1);
    expect(result.stderr).toContain("Design folder not found");
    expect(result.stderr).toContain(path.join(projectDir, ".design"));
    expect(await readdir(projectDir)).toEqual([]);
  } finally {
    await rm(projectDir, { recursive: true, force: true });
  }
});
