import { spawn, type ChildProcess } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const cliPath = fileURLToPath(new URL("../../dist/cli/main.js", import.meta.url));

/**
 * Which CLI to run. By default the tests run the source checkout's build with
 * the test's own Node.js. The packed-install test runs an installed bin instead.
 */
export interface CliLaunch {
  /** An executable, such as `node_modules/.bin/access-design` in a consumer project. */
  executable: string;
  /** The environment, for example a PATH that selects another Node.js runtime. */
  env?: NodeJS.ProcessEnv;
}

function spawnCli(args: string[], cwd: string, launch: CliLaunch | undefined): ChildProcess {
  if (launch) return spawn(launch.executable, args, { cwd, env: launch.env ?? process.env });
  return spawn(process.execPath, [cliPath, ...args], { cwd });
}

export interface CliResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
}

export function runCli(args: string[], cwd: string, launch?: CliLaunch): Promise<CliResult> {
  return new Promise((resolve, reject) => {
    const child = spawnCli(args, cwd, launch);
    let stdout = "";
    let stderr = "";
    child.stdout?.on("data", (chunk: Buffer) => (stdout += chunk.toString()));
    child.stderr?.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`CLI did not exit.\nstdout: ${stdout}\nstderr: ${stderr}`));
    }, 10_000);
    child.on("error", reject);
    child.on("exit", (exitCode) => {
      clearTimeout(timer);
      resolve({ exitCode, stdout, stderr });
    });
  });
}

export interface RunningStudio {
  url: string;
  output(): string;
  /**
   * Sends `signal` (SIGTERM by default) and resolves with the exit code. A
   * Studio process that has not exited after 5 seconds is killed, and the call rejects.
   */
  stop(signal?: NodeJS.Signals): Promise<number | null>;
}

/**
 * Studio processes that this test worker started and that still run. If the worker
 * exits early, for example after an interrupted run, it kills them, so no
 * Studio process outlives the test run.
 */
const runningChildren = new Set<ChildProcess>();
process.on("exit", () => {
  for (const child of runningChildren) child.kill("SIGKILL");
});

export function startStudio(designDir: string, extraArgs: string[] = [], launch?: CliLaunch): Promise<RunningStudio> {
  return startCli([designDir, "--port", "0", ...extraArgs], path.dirname(designDir), launch);
}

export function startCli(args: string[], cwd: string, launch?: CliLaunch): Promise<RunningStudio> {
  const child = spawnCli(args, cwd, launch);
  runningChildren.add(child);
  child.on("exit", () => runningChildren.delete(child));
  let output = "";
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`Studio did not start.\n${output}`));
    }, 10_000);
    const onData = (chunk: Buffer): void => {
      output += chunk.toString();
      const match = /(http:\/\/127\.0\.0\.1:\d+\/)/.exec(output);
      if (match?.[1]) {
        clearTimeout(timer);
        resolve({ url: match[1], output: () => output, stop: (signal) => stopChild(child, signal) });
      }
    };
    child.stdout?.on("data", onData);
    child.stderr?.on("data", (chunk: Buffer) => (output += chunk.toString()));
    child.on("error", reject);
    child.on("exit", (code) => {
      clearTimeout(timer);
      reject(new Error(`Studio exited with code ${String(code)} before starting.\n${output}`));
    });
  });
}

const stopTimeoutMilliseconds = 5_000;

function stopChild(child: ChildProcess, signal: NodeJS.Signals = "SIGTERM"): Promise<number | null> {
  if (child.exitCode !== null || child.signalCode !== null) return Promise.resolve(child.exitCode);
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error(`Studio did not exit within ${stopTimeoutMilliseconds} ms after ${signal}.`));
    }, stopTimeoutMilliseconds);
    child.once("exit", (code) => {
      clearTimeout(timer);
      resolve(code);
    });
    child.kill(signal);
  });
}
