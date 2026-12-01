import { expect, test } from "vitest";
import { frameDiagnostics } from "./frameDiagnostics";

test("lists frame messages before arrangement messages, with the full text of all of them", () => {
  expect(frameDiagnostics(["Invalid width", "Showing the last valid version of this screen."], ["Invalid row"])).toEqual({
    messages: ["Invalid width", "Showing the last valid version of this screen.", "Invalid row"],
    fullText: "Invalid width\nShowing the last valid version of this screen.\nInvalid row",
  });
});

test("shows arrangement messages alone, and nothing when there are no messages", () => {
  expect(frameDiagnostics([], ["Row 0, column 1 is declared by 2 screens."])).toEqual({
    messages: ["Row 0, column 1 is declared by 2 screens."],
    fullText: "Row 0, column 1 is declared by 2 screens.",
  });
  expect(frameDiagnostics(["Invalid width"])).toEqual({ messages: ["Invalid width"], fullText: "Invalid width" });
  expect(frameDiagnostics([], [])).toBeUndefined();
  expect(frameDiagnostics([])).toBeUndefined();
});
