import { expect, test } from "vitest";
import { formatDiagnostic, formatReport } from "./formatReport.js";

test("formats diagnostics with optional file positions", () => {
  expect(formatDiagnostic({
    path: "screens/home.html", severity: "error", code: "missing-resource", message: "Image not found.",
  })).toBe("screens/home.html: error missing-resource: Image not found.");
  expect(formatDiagnostic({
    path: "screens/home.html", line: 4, severity: "warning", code: "screen-size", message: "Check dimensions.",
  })).toBe("screens/home.html:4:1: warning screen-size: Check dimensions.");
  expect(formatDiagnostic({
    path: "screens/home.html", line: 4, column: 8, severity: "warning", code: "screen-size", message: "Check dimensions.",
  })).toBe("screens/home.html:4:8: warning screen-size: Check dimensions.");
});

test("prints diagnostics before the summary and counts errors and warnings separately", () => {
  expect(formatReport({ screenCount: 2, stylesheetCount: 1, diagnostics: [
    { path: "screens/home.html", severity: "error", code: "missing-resource", message: "Image not found." },
    { path: "screens/mobile.html", severity: "warning", code: "screen-size", message: "Check dimensions." },
  ] }, ".design")).toBe(
    "screens/home.html: error missing-resource: Image not found.\n" +
    "screens/mobile.html: warning screen-size: Check dimensions.\n" +
    "Checked 2 screens and 1 stylesheet in .design: 1 error, 1 warning.\n" +
    "Paths are relative to the design folder. These checks do not cover rendering: review the screens in Studio.",
  );
});

test("formats an empty report without diagnostic lines", () => {
  expect(formatReport({ screenCount: 0, stylesheetCount: 0, diagnostics: [] }, "designs")).toBe(
    "Checked 0 screens and 0 stylesheets in designs: 0 errors, 0 warnings.\n" +
    "Paths are relative to the design folder. These checks do not cover rendering: review the screens in Studio.",
  );
});
