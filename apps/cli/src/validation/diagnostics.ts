/** Warnings do not fail validation; rendering-dependent results need browser review. */
export type DiagnosticSeverity = "error" | "warning";

export interface Diagnostic {
  severity: DiagnosticSeverity;
  code: string;
  /** Path relative to the design folder, with forward slashes. */
  path: string;
  /** 1-based source position, when the problem has one. */
  line?: number;
  column?: number;
  /** Messages omit the file path; callers supply it. */
  message: string;
}

export interface ValidationReport {
  screenCount: number;
  /** Count distinct local stylesheets only. */
  stylesheetCount: number;
  /** Sorted by path, then line, then column. */
  diagnostics: Diagnostic[];
}
