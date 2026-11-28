import { expect, test, vi } from "vitest";
import { errorMessage, reportCommandError } from "./commandErrors.js";

test("prints a prefixed error and returns the requested exit code", ({ onTestFinished }) => {
  const stderr = vi.spyOn(console, "error").mockImplementation(() => undefined);
  onTestFinished(() => stderr.mockRestore());
  expect(reportCommandError("Failed.")).toBe(1);
  expect(stderr).toHaveBeenLastCalledWith("access-design: Failed.");
  expect(reportCommandError("Invalid usage.", 2)).toBe(2);
  expect(stderr).toHaveBeenLastCalledWith("access-design: Invalid usage.");
});

test("formats Error messages and other thrown values", () => {
  expect(errorMessage(new Error("Failed."))).toBe("Failed.");
  expect(errorMessage("Failed.")).toBe("Failed.");
  expect(errorMessage(null)).toBe("null");
  expect(errorMessage(42)).toBe("42");
});
