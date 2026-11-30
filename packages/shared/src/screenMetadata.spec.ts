import { expect, test } from "vitest";
import { parseDimensionValue, readScreenMetadata } from "./screenMetadata.js";

test("accepts positive decimal dimensions and rejects unsupported forms", () => {
  for (const [value, expected] of [["390", 390], [" 390.5\n", 390.5], [".5", 0.5]] as const) {
    expect(parseDimensionValue(value)).toBe(expected);
  }
  for (const value of [null, "", "0", "0.0", "-1", "+390", "390.", "390px", "1e3", "Infinity", "NaN", "calc(390px)", "390 844"]) {
    expect(parseDimensionValue(value), String(value)).toBe(undefined);
  }
});

test("normalizes metadata names and screen titles independently of dimensions", () => {
  expect(readScreenMetadata({
    title: "  Mobile\n screen ",
    meta: [{ name: " Access-Design-Width ", content: "390.5" }],
  }, "fallback.html")).toStrictEqual({ name: "Mobile screen", size: { width: 390.5 }, diagnostics: [] });
  expect(readScreenMetadata({ title: " ", meta: [] }, "choose-a_space.html").name).toBe("Choose a space");
});

test("reports duplicate and invalid axes without discarding the valid axis", () => {
  const duplicate = readScreenMetadata({ title: "Screen", meta: [
    { name: "access-design-width", content: "390" },
    { name: "ACCESS-DESIGN-WIDTH", content: "390" },
    { name: "access-design-height", content: "844" },
  ] }, "screen.html");
  expect(duplicate.size).toStrictEqual({ height: 844 });
  expect(duplicate.diagnostics[0]?.code).toBe("duplicate-dimension-metadata");
  const invalid = readScreenMetadata({ title: "Screen", meta: [
    { name: "access-design-width", content: null },
  ] }, "screen.html");
  expect(invalid.diagnostics[0]?.code).toBe("invalid-dimension-metadata");
});
