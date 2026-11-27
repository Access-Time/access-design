import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { createDesignFolder } from "./support/designFolder.js";
import { startOtherServer } from "./support/otherServer.js";
import { runCli, startViewer } from "./support/viewerProcess.js";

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
    const first = await startViewer(folder.designDir);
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

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  test(`stops on ${signal} while a viewer follows live updates`, async ({ page }) => {
    const folder = await createDesignFolder({ "screens/live.html": "<title>Live</title><p>Live</p>" });
    try {
      const viewer = await startViewer(folder.designDir);
      const connected = page.waitForResponse((response) => response.url().endsWith("/api/events"));
      await page.goto(viewer.url);
      await connected;
      await expect(page.getByRole("figure", { name: "Live" })).toBeVisible();

      // The open change stream and the folder watcher must not keep the process alive.
      expect(await viewer.stop(signal)).toBe(0);
    } finally {
      await folder.dispose();
    }
  });
}

test("serves an existing design folder on a loopback URL and stops cleanly", async () => {
  const folder = await createDesignFolder({ "screens/empty.html": "<title>Empty</title>" });
  try {
    const viewer = await startViewer(folder.designDir);
    expect(viewer.output()).toContain(folder.designDir);

    const response = await fetch(viewer.url);
    expect(response.status).toBe(200);
    expect(await viewer.stop()).toBe(0);
  } finally {
    await folder.dispose();
  }
});
