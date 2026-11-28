import { chmod, cp, mkdir, rm } from "node:fs/promises";

// Assemble the public npm package without publishing the private workspace
// apps. Each app owns its build; this script owns the distribution layout.
const targets = process.argv.slice(2);
const apps = targets.length > 0 ? targets : ["cli", "studio"];
// A full build also removes outputs left by older repository layouts.
if (targets.length === 0) await rm(new URL("../dist/", import.meta.url), { recursive: true, force: true });
for (const app of apps) {
  if (app !== "cli" && app !== "studio") throw new Error(`Unknown app: ${app}`);
  const destination = new URL(`../dist/${app}/`, import.meta.url);
  await rm(destination, { recursive: true, force: true });
  await mkdir(destination, { recursive: true });
  await cp(new URL(`../apps/${app}/dist/`, import.meta.url), destination, { recursive: true });
  if (app === "cli") await chmod(new URL("main.js", destination), 0o755);
}
