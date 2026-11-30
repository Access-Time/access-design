import { expect, test } from "vitest";
import { isScreenMetadata } from "./isScreenMetadata";

const diagnostic = {
  code: "invalid-dimension-metadata",
  axis: "width",
  metadataName: "access-design:width",
  values: ["wide", null],
  message: "The width is not a positive number.",
};

test("accepts metadata with a name, a full, partial, or empty size, and diagnostics", () => {
  expect(isScreenMetadata({ name: "Home", size: { width: 390, height: 844 }, diagnostics: [] })).toBe(true);
  expect(isScreenMetadata({ name: "", size: { height: 0.5 }, diagnostics: [diagnostic] })).toBe(true);
  expect(isScreenMetadata({ name: "Home", size: {}, diagnostics: [{ ...diagnostic, code: "duplicate-dimension-metadata", axis: "height", values: [] }] })).toBe(true);
});

test.each([
  ["null", null],
  ["a string", "Home"],
  ["a missing name", { size: {}, diagnostics: [] }],
  ["a name that is not text", { name: 1, size: {}, diagnostics: [] }],
  ["a missing size", { name: "Home", diagnostics: [] }],
  ["a null size", { name: "Home", size: null, diagnostics: [] }],
  ["a zero width", { name: "Home", size: { width: 0 }, diagnostics: [] }],
  ["a negative height", { name: "Home", size: { height: -1 }, diagnostics: [] }],
  ["an infinite width", { name: "Home", size: { width: Infinity }, diagnostics: [] }],
  ["a width that is not a number", { name: "Home", size: { width: "390" }, diagnostics: [] }],
  ["missing diagnostics", { name: "Home", size: {} }],
  ["diagnostics that are not a list", { name: "Home", size: {}, diagnostics: {} }],
])("rejects metadata with %s", (_name, metadata) => {
  expect(isScreenMetadata(metadata)).toBe(false);
});

test.each([
  ["an unknown code", { ...diagnostic, code: "invalid-title" }],
  ["an unknown axis", { ...diagnostic, axis: "depth" }],
  ["a missing metadata name", { ...diagnostic, metadataName: undefined }],
  ["a missing message", { ...diagnostic, message: undefined }],
  ["values that are not a list", { ...diagnostic, values: "wide" }],
  ["a value that is a number", { ...diagnostic, values: [390] }],
  ["null", null],
])("rejects a diagnostic with %s", (_name, value) => {
  expect(isScreenMetadata({ name: "Home", size: {}, diagnostics: [value] })).toBe(false);
});
