# Coding standards for Access Design

Read this guide before implementing, refactoring, or reviewing code. It follows the module, component, and testing conventions used in Sprout, Hatch Kit, and Access Guild, adapted to this product.

“Must” marks a requirement. “Prefer” marks a default with justified exceptions. Record exceptions in the change description.

The [product specification](.james/html-design-canvas/spec.md) owns product behavior. The [glossary](GLOSSARY.md) owns domain terms. This guide owns engineering conventions. Planning entry points belong in the [planning index](.james/html-design-canvas/README.md). Document setup and commands when they are delivered.

These standards are established before implementation. Product implementation still requires explicit authorization. The proposed source tree, renderer, and unfinished technical contracts remain subject to the [decision register](.james/html-design-canvas/docs/planning/decisions.md).

## Module boundaries

- Keep interfaces small. Hide meaningful parsing, resource resolution, lifecycle, or rendering behavior behind the module that owns it.
- Extract a module when it removes repeated complexity or isolates behavior that varies. Prefer direct calls over wrappers that only rename arguments.
- Keep code with its feature until unrelated consumers establish a shared need. Similar names or styling alone do not justify shared abstractions.
- Keep calculations pure where practical. Put filesystem, network, and browser effects at explicit boundaries with clear ownership and cleanup.
- Retain one npm package. Introduce dependencies for demonstrated requirements and document consequential tradeoffs.

Use the responsibilities in the [project structure proposal](.james/html-design-canvas/docs/planning/project-structure.md) when creating the implementation:

- The design contract owns serializable snapshot types and shared invariants. It has no Node.js, React, or DOM dependency.
- The workspace module owns folder discovery, resource resolution, and change detection. It exposes read-only snapshots and change subscriptions.
- The server owns HTTP transport, resource delivery, and change notifications. It uses workspace results instead of repeating discovery rules.
- The renderer owns HTML/CSS loading, screen sizing, style isolation, resource behavior, and internal element targeting.
- The canvas owns automatic placement, transforms, gestures, focus, and Fit. It consumes screen records and bounds rather than parsing source files.
- React interface components display navigation and controls. They use those module interfaces instead of implementing source or renderer rules again.
- The CLI owns command options, validation, process startup, and shutdown. The operating skill uses supported public commands.

The responsibilities constrain implementation. They do not require empty folders, speculative interfaces, or a separate scaffolding phase.

## Component layout and composition

New React component families must use a PascalCase folder named after the primary export:

```text
PagesPanel/
  PagesPanel.tsx
  index.ts
```

- Colocate component-specific hooks, helpers, subparts, and focused tests in that folder. Add each file when the behavior needs it.
- Export public components and types through `index.ts`. Callers outside the family must use that entry point.
- Use `.spec.ts` and `.spec.tsx` for focused colocated tests. Use `.spec.ts` for browser journeys under `e2e/`. Configure discovery to match when tooling is added.
- Keep helpers used by one component with that component. Put shared helpers in their owning domain module.
- Keep state close to its consumers. Lift state when consumers share live state. Use context for a clear shared contract.
- Prefer `children`, explicit variants, and compound parts when they simplify composition. Avoid interacting boolean props that create unclear combinations.
- Keep simple local interaction in the component. Extract hooks for meaningful subscriptions, effects, and cleanup, rather than forwarding existing values.
- Storybook is not part of the accepted stack. Do not require stories or add its tooling solely to copy another project's conventions.

## TypeScript and mechanical checks

- Use TypeScript and ES modules for new production code. Use `import type` for type-only dependencies.
- Enable strict type checking, unused-local and unused-parameter checks, and switch fallthrough checks when implementation configuration is added.
- Keep browser and Node.js type environments separate. Browser code must not acquire Node.js globals through a shared configuration.
- Treat external values as `unknown` until validated or narrowed. Check command inputs, filesystem-derived metadata, and transport data at their boundaries.
- Prefer inferred local types and explicit public contracts. Avoid `any`, unchecked assertions, and non-null assertions that conceal missing validation.
- Represent distinct states explicitly when they have different valid operations. Keep domain rules in one owner instead of duplicating them across CLI and viewer.
- Follow the affected file's formatting. New TypeScript uses two-space indentation, double quotes, and semicolons until formatter configuration owns these choices.

Use Sprout's ESLint and strict TypeScript approach as the implementation baseline. Include React Hooks rules for React code and the correct runtime globals for each file group. Add executable configuration with the first implementation slice; this document does not claim those checks exist now. A separate formatter is not selected here.

Tool configuration is authoritative for mechanically checked rules once delivered. Review still checks module boundaries and product behavior. Rule suppressions must be narrow and explain the concrete reason.

## Rendering and source ownership

- Treat design HTML/CSS as author-owned input. Viewing, navigation, gestures, live updates, and validation must preserve design-folder bytes.
- Share title, dimension-metadata, and discovery rules across consumers. Keep sizing precedence and supported behavior aligned with the [folder contract](.james/html-design-canvas/docs/planning/design-folder-contract.md).
- Keep renderer experiments behind the rendering interface. Select a production approach from measured fidelity and targeting evidence.
- Keep authored screen dimensions distinct from canvas zoom and browser viewport dimensions. Document supported CSS behavior and known limits.
- Preserve pan and zoom during ordinary updates. Recalculate placement from current screen bounds without introducing stored coordinates.
- Confine resource serving to the selected design folder, including decoded paths and symbolic-link resolution. Bind the local server to loopback.
- Keep authored application interactions inert while preserving internal element targeting. Verify both requirements together through the browser.
- Give watchers, streams, observers, event listeners, and resource handles explicit owners. Clean them up on replacement and shutdown.
- Keep the frozen files under `.james/html-design-canvas/docs/design/reference/` unchanged. Create derived fixtures as specified by the product spec.

## Viewer interface

- Match the [approved visual reference](.james/html-design-canvas/docs/design/README.md). Reuse its values and official icons rather than introducing a new visual system.
- Use semantic controls, accessible names, visible focus, and keyboard access for viewer navigation and zoom controls.
- Keep live canvas transforms outside React updates that would rerender every screen on each pointer movement. Measure before adding memoization or virtualization.
- Provide actionable loading, empty, and error states where applicable. Keep diagnostics separate from author-owned design content.
- Do not infer new product features from conventions in another project. Ionic, Tailwind, backend services, localization frameworks, and native runtimes are not selected here.

## Errors and local process behavior

- Include the affected relative path and corrective action in authoring diagnostics. Keep diagnostic codes stable once specified.
- Distinguish invalid source from transient read failures and process errors. Preserve causes for debugging without exposing unrelated local files or secrets.
- Report failures explicitly. Retain the last valid view for detectable transient or invalid states under the documented live-update policy.
- Keep validation read-only. Static checks must not reject valid CSS merely because they cannot evaluate it.
- Stop only resources owned by the current process. Report missing folders and port conflicts without creating folders or terminating unrelated processes.

## Tests and verification

- Use the consumer-project boundary defined in the spec: launch the packaged process against a disposable design folder, then drive the public CLI and browser.
- Assert observable results with independent expectations. Do not assert private scanner structure, React state, or CSS transformation internals.
- Add focused module tests only where they verify meaningful public behavior efficiently. A new component, hook, or helper file does not automatically require a matching test.
- Cover relevant errors, interrupted updates, resource changes, and cleanup. Add regression coverage for behavior fixes.
- Use real browser checks for CSS sizing, fonts, style isolation, targeting, and gestures. A simulated DOM does not establish these behaviors.
- Verify actual T3 Code internal-element feedback attachment at the renderer gate. A wrapper selection or successful hit test alone is insufficient.
- Check source preservation byte-for-byte. Use disposable fixtures for edits and preserve the frozen reference.
- Compare visuals under the controlled conditions in the spec. Test automatic placement separately from historical reference coordinates.
- Record performance fixture size, environment, mounted screens, update timings, and gesture results. Do not invent a screen-count cap or performance guarantee.
- When delivered, run lint, type checking, relevant tests, and affected browser journeys. Run a build for runtime, packaging, asset, or build changes.
- Verify the installed npm artifact in a clean consumer project for packaging changes. Source-checkout success alone does not prove distribution works.
- Report executed, failed, blocked, and unrun checks accurately. Check script availability in `package.json`; do not present planned commands as working commands.
- Documentation-only changes require verified facts, links, and command claims. They do not require invented runtime tests.

## Scope and maintenance

- Keep migrations and refactors within the task's scope. Preview aids are not production code that must be migrated to these conventions.
- Keep the operating skill self-contained. It must use delivered commands and format rules rather than machine-specific paths or assumed browser tools.
- Update this guide when an engineering convention changes. Keep product requirements in the spec and detailed decisions in the planning documents.
- Preserve unrelated work. Coding standards do not authorize product implementation, publication, or deployment.
