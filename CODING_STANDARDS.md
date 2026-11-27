# Coding standards

Apply these rules when writing, changing, or reviewing code.

- Keep modules focused and interfaces small. Add abstractions only when they solve a current need.
- Use clear, consistent names. Follow the [glossary](GLOSSARY.md) for domain terms.
- Keep related code together. Use PascalCase folders for React components, with their hooks, helpers, and tests nearby.
- Use strict TypeScript. Validate external input and narrow unknown values instead of bypassing type checks.
- Follow the configured lint and formatting rules. Until configured, match the surrounding code.
- Handle errors explicitly. Give useful messages and release resources when work ends.
- Test observable behavior, including relevant error cases. Add regression tests for bug fixes.
- Write comments that explain reasons and constraints. Update documentation when behavior changes.
- Keep changes focused. Run available checks and report failures or checks you could not run.

## Folder structure

Use a PascalCase folder named after each component’s primary export:

```text
src/viewer/
  components/
    PagesPanel/
      PagesPanel.tsx
      PagesPanel.spec.tsx
      usePagesPanel.ts
      pagesPanel.utils.ts
      index.ts
  hooks/
  lib/
```

Keep component-specific hooks, helpers, subparts, and tests in the component folder. Add files only when needed.
Export public components and types through `index.ts`. External callers use that entry point.
Put hooks shared across component families in `src/viewer/hooks/` and shared pure helpers in `src/viewer/lib/`.
Keep Node.js and domain helpers with their owning modules.

