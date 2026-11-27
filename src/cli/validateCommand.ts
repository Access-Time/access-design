import type { Diagnostic, ValidationReport } from "../validation/diagnostics.js";

/** Formats one diagnostic as `path[:line:column]: severity code: message`. */
export function formatDiagnostic(diagnostic: Diagnostic): string {
  const position = diagnostic.line === undefined ? "" : `:${diagnostic.line}:${diagnostic.column ?? 1}`;
  return `${diagnostic.path}${position}: ${diagnostic.severity} ${diagnostic.code}: ${diagnostic.message}`;
}

/** Formats the report: one line per diagnostic, then a summary. */
export function formatReport(report: ValidationReport, designFolderLabel: string): string {
  const errors = report.diagnostics.filter((diagnostic) => diagnostic.severity === "error").length;
  const warnings = report.diagnostics.length - errors;
  const lines = report.diagnostics.map(formatDiagnostic);
  lines.push(
    `Checked ${count(report.screens, "screen")} and ${count(report.stylesheets, "stylesheet")} in ${designFolderLabel}: ` +
      `${count(errors, "error")}, ${count(warnings, "warning")}.`,
    "Paths are relative to the design folder. These checks do not cover rendering: review the screens in the viewer.",
  );
  return lines.join("\n");
}

function count(value: number, noun: string): string {
  return `${value} ${noun}${value === 1 ? "" : "s"}`;
}
