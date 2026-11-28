import type { Diagnostic, ValidationReport } from "../validation/diagnostics.js";

export function formatDiagnostic(diagnostic: Diagnostic): string {
  const position = diagnostic.line === undefined ? "" : `:${diagnostic.line}:${diagnostic.column ?? 1}`;
  return `${diagnostic.path}${position}: ${diagnostic.severity} ${diagnostic.code}: ${diagnostic.message}`;
}

export function formatReport(report: ValidationReport, designFolderLabel: string): string {
  const errors = report.diagnostics.filter((diagnostic) => diagnostic.severity === "error").length;
  const warnings = report.diagnostics.length - errors;
  const lines = report.diagnostics.map(formatDiagnostic);
  lines.push(
    `Checked ${count(report.screenCount, "screen")} and ${count(report.stylesheetCount, "stylesheet")} in ${designFolderLabel}: ` +
      `${count(errors, "error")}, ${count(warnings, "warning")}.`,
    "Paths are relative to the design folder. These checks do not cover rendering: review the screens in Studio.",
  );
  return lines.join("\n");
}

function count(value: number, noun: string): string {
  return `${value} ${noun}${value === 1 ? "" : "s"}`;
}
