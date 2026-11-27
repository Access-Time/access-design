/**
 * Validation diagnostics. The skill (skills/access-design/SKILL.md) lists every
 * code and its correction.
 */

/**
 * - `error`: the folder breaks a format rule or a local reference cannot load. Validation fails.
 * - `warning`: the source is valid, but its result depends on rendering. Check it in the viewer. Validation still passes.
 */
export type DiagnosticSeverity = "error" | "warning";

export interface Diagnostic {
  severity: DiagnosticSeverity;
  code: string;
  /** Path relative to the design folder, with forward slashes. */
  path: string;
  /** 1-based source position, when the problem has one. */
  line?: number;
  column?: number;
  /** A complete sentence that says what is wrong and how to correct it. It does not include the path. */
  message: string;
}

export interface ValidationReport {
  /** Number of discovered screens. */
  screens: number;
  /** Number of distinct local stylesheets that the screens load. */
  stylesheets: number;
  /** Sorted by path, then line, then column. */
  diagnostics: Diagnostic[];
}
