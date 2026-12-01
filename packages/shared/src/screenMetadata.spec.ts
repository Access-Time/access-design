import { expect, test } from "vitest";
import { parseArrangementValue, parseDimensionValue, readScreenMetadata } from "./screenMetadata.js";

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
  }, "fallback.html")).toStrictEqual({ name: "Mobile screen", size: { width: 390.5 }, diagnostics: [], arrangementMetadata: { diagnostics: [] } });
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

test("accepts signed whole arrangement indices and rejects unsupported forms", () => {
  for (const [value, expected] of [["0", 0], ["-0", 0], [" -3\n", -3], ["12", 12], ["007", 7], ["9007199254740991", 9007199254740991], ["-9007199254740991", -9007199254740991]] as const) {
    expect(parseArrangementValue(value), String(value)).toBe(expected);
  }
  for (const value of [null, "", " ", "+1", "1.5", "1.0", ".5", "1px", "1e3", "Infinity", "NaN", "--1", "1 2", "one", "9007199254740992", "-9007199254740992"]) {
    expect(parseArrangementValue(value), String(value)).toBe(undefined);
  }
});

test("reads optional arrangement indices without a missing-partner diagnostic", () => {
  const read = (meta: { name: string; content: string | null }[]) => readScreenMetadata({ title: "Screen", meta }, "screen.html").arrangementMetadata;
  expect(read([])).toStrictEqual({ diagnostics: [] });
  expect(read([{ name: " Access-Design-Row ", content: " -2 " }])).toStrictEqual({ row: -2, diagnostics: [] });
  expect(read([{ name: "access-design-column", content: "0" }])).toStrictEqual({ column: 0, diagnostics: [] });
  expect(read([{ name: "access-design-row", content: "1" }, { name: "access-design-column", content: "3" }]))
    .toStrictEqual({ row: 1, column: 3, diagnostics: [] });
});

test("reports invalid and duplicate arrangement tags apart from dimension diagnostics", () => {
  const metadata = readScreenMetadata({ title: "Screen", meta: [
    { name: "access-design-row", content: "1" },
    { name: "ACCESS-DESIGN-ROW", content: "1" },
    { name: "access-design-column", content: "1.5" },
    { name: "access-design-width", content: "390" },
  ] }, "screen.html");
  expect(metadata.diagnostics).toStrictEqual([]);
  expect(metadata.size).toStrictEqual({ width: 390 });
  expect(metadata.arrangementMetadata).toStrictEqual({ diagnostics: [
    {
      code: "duplicate-arrangement-metadata",
      axis: "row",
      metadataName: "access-design-row",
      values: ["1", "1"],
      message: "access-design-row is declared 2 times. Keep exactly one access-design-row tag.",
    },
    {
      code: "invalid-arrangement-metadata",
      axis: "column",
      metadataName: "access-design-column",
      values: ["1.5"],
      message: 'access-design-column has the value "1.5". Use a whole number without units, such as "0" or "-1".',
    },
  ] });
  const missingContent = readScreenMetadata({ title: "Screen", meta: [{ name: "access-design-column", content: null }] }, "screen.html");
  expect(missingContent.arrangementMetadata.diagnostics.map(({ code, values, message }) => ({ code, values, message }))).toStrictEqual([{
    code: "invalid-arrangement-metadata",
    values: [null],
    message: 'access-design-column has no content attribute. Use a whole number without units, such as "0" or "-1".',
  }]);
});
