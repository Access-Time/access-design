import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { expect, test as base, vi } from "vitest";
import { exportCommand } from "./exportCommand.js";

const test = base.extend<{ root: string }>({
  root: async ({}, use) => {
    const root = await mkdtemp(path.join(tmpdir(), "access-design-export-command-"));
    try {
      await use(root);
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  },
});

test("reports a missing design folder and writes no output", async ({ root, onTestFinished }) => {
  const report = vi.spyOn(console, "error").mockImplementation(() => {});
  onTestFinished(() => { report.mockRestore(); });
  const designDir = path.join(root, ".design");
  const output = path.join(root, "review.html");
  expect(await exportCommand({ designDir, studioDir: root, output, selectors: ["Home"] })).toBe(1);
  expect(report).toHaveBeenCalledWith(expect.stringContaining(`Design folder not found: ${designDir}`));
  await expect(readFile(output)).rejects.toMatchObject({ code: "ENOENT" });
});

test("reports an output path without an HTML extension", async ({ root, onTestFinished }) => {
  const report = vi.spyOn(console, "error").mockImplementation(() => {});
  onTestFinished(() => { report.mockRestore(); });
  const output = path.join(root, "review.txt");
  expect(await exportCommand({ designDir: root, studioDir: root, output, selectors: ["Home"] })).toBe(1);
  expect(report).toHaveBeenCalledWith(expect.stringContaining("Give an output path ending in .html."));
  await expect(readFile(output)).rejects.toMatchObject({ code: "ENOENT" });
});

test("writes the selected screen and leaves an existing export intact", async ({ root, onTestFinished }) => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  onTestFinished(() => { log.mockRestore(); });
  await mkdir(path.join(root, "screens"));
  await writeFile(path.join(root, "entry-document.html"), "<!doctype html><html><head></head><body></body></html>");
  await writeFile(path.join(root, "screens/home.html"), "<title>Home</title>");
  const output = path.join(root, "review.html");
  const options = { designDir: root, studioDir: root, output, selectors: ["Home"] };
  expect(await exportCommand(options)).toBe(0);
  expect(log).toHaveBeenCalledWith(`Exported 1 screen to ${output}.`);
  const original = await readFile(output, "utf8");
  expect(original).toContain('"screens/home.html"');
  await expect(exportCommand(options)).rejects.toThrow("Export output already exists");
  expect(await readFile(output, "utf8")).toBe(original);
});

test("does not report a screen link to a screen that the export leaves out", async ({ root, onTestFinished }) => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
  const report = vi.spyOn(console, "error").mockImplementation(() => {});
  onTestFinished(() => { log.mockRestore(); warn.mockRestore(); report.mockRestore(); });
  await mkdir(path.join(root, "screens"));
  await writeFile(path.join(root, "entry-document.html"), "<!doctype html><html><head></head><body></body></html>");
  await writeFile(path.join(root, "screens/home.html"), '<title>Home</title><a data-access-design-link="next.html">Next</a>');
  await writeFile(path.join(root, "screens/next.html"), "<title>Next</title>");
  const output = path.join(root, "review.html");
  expect(await exportCommand({ designDir: root, studioDir: root, output, selectors: ["Home"] })).toBe(0);
  expect(log.mock.calls).toEqual([[`Exported 1 screen to ${output}.`]]);
  expect(warn).not.toHaveBeenCalled();
  expect(report).not.toHaveBeenCalled();
  expect(await readFile(output, "utf8")).not.toContain('"screens/next.html"');
});

test("lists the exported screens with every page that holds them", async ({ root, onTestFinished }) => {
  const log = vi.spyOn(console, "log").mockImplementation(() => {});
  onTestFinished(() => { log.mockRestore(); });
  await mkdir(path.join(root, "screens/sign-in/reset/mobile"), { recursive: true });
  await mkdir(path.join(root, "screens/library"));
  await writeFile(path.join(root, "entry-document.html"), "<!doctype html><html><head></head><body></body></html>");
  await writeFile(path.join(root, "screens/sign-in/reset/mobile/step.html"), "<title>Step</title>");
  await writeFile(path.join(root, "screens/library/components.html"), "<title>Components</title>");
  const output = path.join(root, "review.html");
  expect(await exportCommand({ designDir: root, studioDir: root, output, selectors: ["Step"] })).toBe(0);
  const data = /<script type="application\/json" id="access-design-data">(.*?)<\/script>/s.exec(await readFile(output, "utf8"))?.[1];
  expect(JSON.parse(data ?? "null")).toMatchObject({
    kind: "export",
    pages: [{ path: "sign-in" }, { path: "sign-in/reset" }, { path: "sign-in/reset/mobile" }],
    screens: [{ path: "screens/sign-in/reset/mobile/step.html", page: "sign-in/reset/mobile", name: "Step" }],
  });
});
