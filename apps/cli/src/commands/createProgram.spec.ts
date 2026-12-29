import { expect, test, vi } from "vitest";
import { createProgram, type CommandHandlers } from "./createProgram.js";

function setup(argv: readonly string[] = []) {
  const handlers = {
    serve: vi.fn<CommandHandlers["serve"]>().mockResolvedValue(undefined),
    validate: vi.fn<CommandHandlers["validate"]>().mockResolvedValue(undefined),
    build: vi.fn<CommandHandlers["build"]>().mockResolvedValue(undefined),
    export: vi.fn<CommandHandlers["export"]>().mockResolvedValue(undefined),
    share: vi.fn<CommandHandlers["share"]>().mockResolvedValue(undefined),
  };
  const program = createProgram(handlers, argv);
  let stdout = "";
  let stderr = "";
  for (const command of [program, ...program.commands]) {
    command.configureOutput({
      writeOut: (text) => { stdout += text; },
      writeErr: (text) => { stderr += text; },
    });
  }
  return { program, handlers, stdout: () => stdout, stderr: () => stderr };
}

test("serves the default design folder on the default port", async () => {
  const { program, handlers } = setup();
  await program.parseAsync([], { from: "user" });
  expect(handlers.serve).toHaveBeenCalledExactlyOnceWith({ designDir: ".design", port: 4317, portGiven: false });
  expect(handlers.validate).not.toHaveBeenCalled();
});

test.each([
  { argv: ["designs", "--port", "0"], designDir: "designs", port: 0, portGiven: true },
  { argv: ["--port", "65535", "designs"], designDir: "designs", port: 65535, portGiven: true },
  { argv: ["--port=4320"], designDir: ".design", port: 4320, portGiven: true },
  { argv: ["--port", "4317"], designDir: ".design", port: 4317, portGiven: true },
])("serves with arguments $argv", async ({ argv, designDir, port, portGiven }) => {
  const { program, handlers } = setup(argv);
  await program.parseAsync(argv, { from: "user" });
  expect(handlers.serve).toHaveBeenCalledExactlyOnceWith({ designDir, port, portGiven });
});

test.each([
  { argv: ["validate"], designDir: ".design" },
  { argv: ["validate", "designs"], designDir: "designs" },
])("routes validation for $argv", async ({ argv, designDir }) => {
  const { program, handlers } = setup(argv);
  await program.parseAsync(argv, { from: "user" });
  expect(handlers.validate).toHaveBeenCalledExactlyOnceWith(designDir);
  expect(handlers.serve).not.toHaveBeenCalled();
});

test.each([
  { argv: ["run"], designDir: ".design", port: 4317, portGiven: false },
  { argv: ["run", "designs", "--port", "0"], designDir: "designs", port: 0, portGiven: true },
  { argv: ["run", "--port=4320"], designDir: ".design", port: 4320, portGiven: true },
  { argv: ["run", "--port=4317"], designDir: ".design", port: 4317, portGiven: true },
])("runs the live canvas for $argv", async ({ argv, designDir, port, portGiven }) => {
  const { program, handlers } = setup(argv);
  await program.parseAsync(argv, { from: "user" });
  expect(handlers.serve).toHaveBeenCalledExactlyOnceWith({ designDir, port, portGiven });
  expect(handlers.build).not.toHaveBeenCalled();
});

test.each([
  { argv: ["build"], designDir: ".design" },
  { argv: ["build", "designs"], designDir: "designs" },
])("routes the static build for $argv", async ({ argv, designDir }) => {
  const { program, handlers } = setup(argv);
  await program.parseAsync(argv, { from: "user" });
  expect(handlers.build).toHaveBeenCalledExactlyOnceWith(designDir);
  expect(handlers.serve).not.toHaveBeenCalled();
  expect(handlers.validate).not.toHaveBeenCalled();
});

test("routes export with multiple screen selectors and an output file", async () => {
  const argv = ["export", "Sign in · Mobile", "screens/sign-in/desktop.html", "--output", "sign-in.html"];
  const { program, handlers } = setup(argv);
  await program.parseAsync(argv, { from: "user" });
  expect(handlers.export).toHaveBeenCalledExactlyOnceWith({
    designDir: ".design",
    selectors: ["Sign in · Mobile", "screens/sign-in/desktop.html"],
    output: "sign-in.html",
  });
});

test("exports one screen from a custom design folder", async () => {
  const argv = ["export", "--design-folder", "designs", "-o", "review.html", "Home"];
  const { program, handlers } = setup(argv);
  await program.parseAsync(argv, { from: "user" });
  expect(handlers.export).toHaveBeenCalledExactlyOnceWith({ designDir: "designs", selectors: ["Home"], output: "review.html" });
});

test("routes share with multiple screen selectors", async () => {
  const argv = ["share", "Sign in · Mobile", "screens/sign-in/desktop.html"];
  const { program, handlers } = setup(argv);
  await program.parseAsync(argv, { from: "user" });
  expect(handlers.share).toHaveBeenCalledExactlyOnceWith({
    designDir: ".design",
    selectors: ["Sign in · Mobile", "screens/sign-in/desktop.html"],
    server: undefined,
  });
});

test("shares one screen from a custom design folder to a given share server", async () => {
  const argv = ["share", "--design-folder", "designs", "--server", "https://share.example.com", "Home"];
  const { program, handlers } = setup(argv);
  await program.parseAsync(argv, { from: "user" });
  expect(handlers.share).toHaveBeenCalledExactlyOnceWith({ designDir: "designs", selectors: ["Home"], server: "https://share.example.com" });
});

test.each([["--help"], ["-h"], ["validate", "--help"], ["validate", "-h"], ["run", "--help"], ["build", "--help"]])("generates help without running a command for %j", async (...argv: string[]) => {
  const result = setup(argv);
  await expect(result.program.parseAsync(argv, { from: "user" })).rejects.toMatchObject({ exitCode: 0 });
  expect(result.stdout()).toContain("Usage: access-design");
  expect(result.stdout()).toContain("design-folder");
  expect(result.stderr()).toBe("");
  expect(result.handlers.serve).not.toHaveBeenCalled();
  expect(result.handlers.validate).not.toHaveBeenCalled();
  expect(result.handlers.build).not.toHaveBeenCalled();
});

test("lists the run, build, export, share, and validate commands in the main help", async () => {
  const result = setup(["--help"]);
  await expect(result.program.parseAsync(["--help"], { from: "user" })).rejects.toMatchObject({ exitCode: 0 });
  expect(result.stdout()).toMatch(/\n\s+run \[options\] \[design-folder\]/);
  expect(result.stdout()).toMatch(/\n\s+build \[options\] \[design-folder\]/);
  expect(result.stdout()).toMatch(/\n\s+export \[options\] <screen\.\.\.>/);
  expect(result.stdout()).toMatch(/\n\s+share \[options\] <screen\.\.\.>/);
  expect(result.stdout()).toMatch(/\n\s+validate \[options\] \[design-folder\]/);
});

test.each([["--help"], ["run", "--help"]])("describes the port retry and port 0 in the help for %j", async (...argv: string[]) => {
  const result = setup(argv);
  await expect(result.program.parseAsync(argv, { from: "user" })).rejects.toMatchObject({ exitCode: 0 });
  const help = result.stdout().replace(/\s+/g, " ");
  expect(help).toContain("--port <number> local server port; if it is busy, the command stops; without this option, Studio uses the next free port; use 0 for any free port");
});

test.each(["-1", "65536", "1.5", "1e3", "4317px", "", "Infinity"])("rejects port %j before starting a server", async (port) => {
  const result = setup();
  await expect(result.program.parseAsync([`--port=${port}`], { from: "user" })).rejects.toMatchObject({ exitCode: 1 });
  expect(result.stderr()).toContain("whole number from 0 to 65535");
  expect(result.handlers.serve).not.toHaveBeenCalled();
});

test.each([
  { argv: ["--port"], exitCode: 1 },
  { argv: ["--unknown"], exitCode: 1 },
  { argv: ["designs", "other"], exitCode: 1 },
  { argv: ["validate", "--fix"], exitCode: 2 },
  { argv: ["validate", "--port", "0"], exitCode: 2 },
  { argv: ["validate", "designs", "other"], exitCode: 2 },
  { argv: ["run", "designs", "other"], exitCode: 1 },
  { argv: ["run", "--port", "x"], exitCode: 1 },
  { argv: ["build", "--port", "0"], exitCode: 1 },
  { argv: ["build", "designs", "other"], exitCode: 1 },
  { argv: ["export", "-o", "review.html"], exitCode: 1 },
  { argv: ["export", "Home"], exitCode: 1 },
  { argv: ["share"], exitCode: 1 },
  { argv: ["share", "Home", "--output", "review.html"], exitCode: 1 },
])("reports usage errors for $argv with code $exitCode", async ({ argv, exitCode }) => {
  const result = setup(argv);
  await expect(result.program.parseAsync(argv, { from: "user" })).rejects.toMatchObject({ exitCode });
  expect(result.stderr()).toContain("Usage:");
  expect(result.handlers.serve).not.toHaveBeenCalled();
  expect(result.handlers.validate).not.toHaveBeenCalled();
  expect(result.handlers.build).not.toHaveBeenCalled();
  expect(result.handlers.export).not.toHaveBeenCalled();
  expect(result.handlers.share).not.toHaveBeenCalled();
});

test.each([
  { argv: ["--", "validate"], port: 4317, designDir: "validate", portGiven: false },
  { argv: ["--port", "0", "validate"], port: 0, designDir: "validate", portGiven: true },
  { argv: ["--", "build"], port: 4317, designDir: "build", portGiven: false },
  { argv: ["--port", "0", "run"], port: 0, designDir: "run", portGiven: true },
])("serves a literal command-named folder for $argv", async ({ argv, port, designDir, portGiven }) => {
  const { program, handlers } = setup(argv);
  await program.parseAsync(argv, { from: "user" });
  expect(handlers.serve).toHaveBeenCalledExactlyOnceWith({ designDir, port, portGiven });
  expect(handlers.validate).not.toHaveBeenCalled();
  expect(handlers.build).not.toHaveBeenCalled();
});

test("serves option-shaped folder names after the end-of-options marker", async () => {
  const argv = ["--", "-1"];
  const { program, handlers } = setup(argv);
  await program.parseAsync(argv, { from: "user" });
  expect(handlers.serve).toHaveBeenCalledExactlyOnceWith({ designDir: "-1", port: 4317, portGiven: false });
});

test.each([
  { argv: ["-h", "--bad"], exitCode: 1 },
  { argv: ["validate", "--help", "--bad"], exitCode: 2 },
  { argv: ["--help", "--port", "x"], exitCode: 0 },
  { argv: ["validate", "one", "two", "--help"], exitCode: 0 },
  { argv: ["--port", "0", "validate", "other"], exitCode: 1 },
  { argv: ["-1"], exitCode: 1 },
  { argv: ["validate", "-1"], exitCode: 2 },
  { argv: ["-1", "--help"], exitCode: 1 },
  { argv: ["validate", "-h0"], exitCode: 2 },
  { argv: ["--port", "--bad", "--help"], exitCode: 1 },
  { argv: ["--help", "--port", "-1"], exitCode: 1 },
  { argv: ["--port", "--", "--help"], exitCode: 1 },
  { argv: ["--help", "--port=-1"], exitCode: 0 },
])("preserves help and dispatch exit status for $argv", async ({ argv, exitCode }) => {
  const result = setup(argv);
  await expect(result.program.parseAsync(argv, { from: "user" })).rejects.toMatchObject({ exitCode });
  expect(result.handlers.serve).not.toHaveBeenCalled();
  expect(result.handlers.validate).not.toHaveBeenCalled();
});
