import { expect, test } from "vitest";
import { readEntryDocumentData } from "./entryDocumentData";
import { entryData, entryPage } from "../test/entryDocument";

test("reads the data of a built entry document and of a live one", () => {
  expect(readEntryDocumentData(entryPage())).toEqual(entryData);
  const live = { ...entryData, live: { instanceId: "a", revision: 3 } };
  expect(readEntryDocumentData(entryPage(JSON.stringify(live)))).toEqual(live);
});

test.each([
  ["a page without a data element", null],
  ["text that is not JSON", "{"],
  ["a snapshot without screen metadata", JSON.stringify({ pages: [], screens: [{ path: "screens/a.html", page: "" }] })],
  ["metadata with an invalid size", JSON.stringify({ pages: [], screens: [{ path: "screens/a.html", page: "", metadata: { name: "A", size: { width: 0 } , diagnostics: [] } }] })],
  ["a missing page list", JSON.stringify({ screens: [] })],
  ["an invalid live revision", JSON.stringify({ pages: [], screens: [], live: { instanceId: "a" } })],
])("rejects %s", (_name, text) => {
  expect(() => readEntryDocumentData(entryPage(text))).toThrow("Run access-design build again");
});
