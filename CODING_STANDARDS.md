# Coding standards

Apply these rules when writing, changing, or reviewing code.

- Keep modules focused and interfaces small. Add abstractions only when they solve a current need.
- Use clear, consistent names. Follow the [glossary](GLOSSARY.md) for domain terms.
- Keep related code together. Use PascalCase folders for React components, with their hooks, helpers, and tests nearby.
- Use strict TypeScript. Validate external input and narrow unknown values instead of bypassing type checks.
- Pin external dependencies to exact versions in every package manifest, including development dependencies. Do not use ranges such as `^`, `~`, or `*`. Keep internal workspace links as `workspace:*`. Update versions deliberately and commit the lockfile with dependency changes. The root `.npmrc` sets `save-exact=true` for dependency additions.
- Follow the configured lint and formatting rules. Until configured, match the surrounding code.
- Handle errors explicitly. Give useful messages and release resources when work ends.
- Add colocated unit tests for new or changed logic, including pure functions and shared helpers. Cover observable outcomes, boundary conditions, and relevant errors. Add regression tests for bug fixes. Integration and end-to-end tests do not replace unit tests.
- Test private helpers through their owning module's public interface. Test static declarations only when their values are a required external contract.
- Make code document itself through clear names, focused functions, and readable structure. Add comments only for unusual behavior, surprising constraints, or reasons the code cannot express. Do not restate what the code does. Improve unclear code before adding an explanation.
- Update documentation when behavior changes.
- Keep changes focused. Run available checks and report failures or checks you could not run.

## React components and logic

Keep React components focused on rendering. Component files import behavior from colocated hooks, models, controllers, or helpers.

- Keep state transitions, calculations, filtering, validation, and data preparation in `.ts` modules.
- Keep requests, subscriptions, retries, DOM effects, and event handling outside component files.
- Use custom hooks to connect React state and lifecycle to those modules. Keep hooks thin. Test the decisions in their owning modules.
- Components can call imported hooks, pass props and handlers, render lists, and use simple display conditions. Do not hide application rules in JSX.
- Keep event callbacks in the hook or controller. A component can forward an argument to an imported handler.
- Keep helpers beside their component when only that component uses them. Move shared logic to `hooks/` or `lib/` only when needed.
- Unit test application logic directly. Do not add component rendering tests, snapshots, or hook-internal tests to prove that props are connected.
- Keep existing browser workflow tests for application integration. They supplement logic unit tests.

Do not move a large component body into a hook and stop there. Extract its decisions into focused, directly testable modules.

## Testing

Use Vitest for colocated logic module tests. Use Playwright for complete browser workflows and package acceptance tests. Specs of DOM-bound modules run in Vitest browser mode with headless Chromium; in Studio, these are the specs in `src/rendering/`, `src/components/ScreenFrame/watchScreenFrame.spec.ts`, `src/components/ScreenFrame/loadScreen.spec.ts`, `src/components/Canvas/worldTransform.spec.ts`, `src/components/Canvas/worldAnimationPause.spec.ts`, and `src/components/Canvas/canvasInteraction.spec.ts`, as `apps/studio/vitest.config.ts` lists them. Other Vitest specs run in Node. Each app or package declares its own test tools, compiler, and required type packages in `devDependencies`. The root scripts orchestrate package tests.

Treat tests as part of implementation. New, changed, extracted, or moved logic must have direct tests for its observable behavior. A function can need tests even when it is pure, deterministic, short, or already exercised by an application test.

Test through the module's public interface. Private helpers can be covered through the exported function that uses them. Do not require one test per function or a fixed number of assertions. Choose cases that would catch a plausible bug in the behavior.

### What to test

| Code or change | Useful coverage |
| --- | --- |
| Sorting, filtering, and matching | Normal inputs, empty inputs where supported, equality, ordering rules, and similar values that must remain distinct. For page filters, distinguish `booking/mobile` from `booking-flow`. |
| Parsing, validation, and normalization | Accepted values, rejected values, missing input, fallback rules, and relevant diagnostics. Test meaningful boundary values. |
| Calculations and state transitions | Limits, precedence, initial state, and transitions that preserve or clear existing state. |
| React application logic | Test state transitions, event decisions, derived values, loading, errors, retries, stale responses, and cleanup through the owning logic module. |
| Filesystem, HTTP, and process behavior | Use focused integration tests with real temporary files, local servers, or child processes when the behavior depends on those resources. |
| A bug fix | Add a regression case that reproduces the bug and fails without the fix. |
| Moved or extracted logic | Preserve existing tests. If only application tests covered the logic, add direct module tests at its new location. |

For example, keep this beside `pages.ts` as `pages.spec.ts`:

```ts
import { expect, test } from "vitest";
import { isInPage } from "./pages.js";

test("page filters include descendants without matching sibling prefixes", () => {
  expect(isInPage("booking/mobile", "booking")).toBe(true);
  expect(isInPage("booking-flow", "booking")).toBe(false);
  expect(isInPage("booking", "")).toBe(false);
});
```

The expected results come from the page rules. Do not calculate expected results with the same algorithm as the implementation.

### What does not need a standalone test

- Type-only declarations, re-exports, and static data with no required external contract.
- A trivial forwarding function whose behavior is already covered through its caller. Test any branching, conversion, or error handling that it adds.
- Framework or library behavior that our code does not change.
- Private implementation details, such as helper call counts or internal variable values.

For example, asserting that `screensFolder` equals `"screens"` adds little by itself. A test that discovers screens in that folder checks useful behavior. Static values still need coverage when compatibility depends on them, such as CLI exit codes or files required in the published package.

### Before marking work complete

1. Identify the behavior added, changed, extracted, or moved. Check that each behavior has an appropriate test.
2. Keep module tests beside their source. Add package test commands to both `pnpm test:unit` and `pnpm test` through the workspace test scripts.
3. Keep test files out of production builds and include them in type checks.
4. Run the relevant tests and type checks. Passing end-to-end tests alone does not establish module coverage.
5. Report the tests added or updated and the checks run. If existing coverage is sufficient, explain which tests cover the behavior.

`pnpm check:specs` fails when a logic module has no sibling `.spec.ts` or `.spec.tsx`. It checks `.ts` files in `apps/*/src`, `apps/*/build`, and `packages/*/src`. It skips `.tsx` files, React hooks (files named `use` followed by an upper-case letter, such as `usePanel.ts`), `.d.ts` files, specs (`name.spec.ts` and `name.spec.tsx`), and modules that only declare types or re-export. It fails when a source root matches no folder or when it finds no source file. To exempt a file, add its path and a short reason to `scripts/spec-exemptions.json`. The reason must be a case from "What does not need a standalone test", "test support module used only by specs" for a helper that only specs import, or "trivial entry" for a process entry point that only calls a tested module, when a package or workflow test starts that entry. The reason names that test. The check only confirms that a spec exists. Reviewers still judge whether the tests are useful.

A review must flag missing coverage for behavior as a required fix. A passing build or application suite does not waive this requirement.

## Folder structure

Use a PascalCase folder named after each component’s primary export:

```text
apps/studio/src/
  components/
    PagesPanel/
      PagesPanel.tsx
      pagesPanelModel.spec.ts
      usePagesPanel.ts
      pagesPanelModel.ts
      index.ts
  hooks/
  lib/
```

Keep component-specific hooks, helpers, subparts, and tests in the component folder. Add files only when needed.
Export public components and types through `index.ts`. External callers use that entry point.
Put hooks shared across component families in `apps/studio/src/hooks/` and shared pure helpers in `apps/studio/src/lib/`.
Keep Node.js and domain helpers with their owning modules.
Keep CLI commands, parsing, validation, server, and filesystem code in `apps/cli/`.
Put code needed by both apps in `packages/shared/` and declare it as a workspace dependency.
Keep shared code free of Node.js, DOM, and React dependencies.
The private shared package exports TypeScript source directly. Exclude test modules from public exports. Let the app bundlers compile shared source; do not require a separate shared build before type checks or tests.
Keep unit tests and tests for one module beside that module. Use root `tests/` for complete application workflows and package installation.

