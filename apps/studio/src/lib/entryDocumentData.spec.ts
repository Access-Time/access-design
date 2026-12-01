import { expect, test } from "vitest";
import { readEntryDocumentData } from "./entryDocumentData";
import { entryData, entryPage } from "../test/entryDocument";

test("reads the data of a built entry document and of a live one", () => {
  expect(readEntryDocumentData(entryPage())).toEqual(entryData);
  const live = { ...entryData, live: { instanceId: "a", revision: 3 } };
  expect(readEntryDocumentData(entryPage(JSON.stringify(live)))).toEqual(live);
  const identified = { ...live, designFolderId: "3f2a" };
  expect(readEntryDocumentData(entryPage(JSON.stringify(identified)))).toEqual(identified);
});

test.each([
  ["a page without a data element", null],
  ["text that is not JSON", "{"],
  ["a snapshot without screen names", JSON.stringify({ pages: [], screens: [{ path: "screens/a.html", page: "" }] })],
  ["a missing page list", JSON.stringify({ screens: [] })],
  ["an invalid live revision", JSON.stringify({ pages: [], screens: [], live: { instanceId: "a" } })],
  ["a design folder ID that is not a string", JSON.stringify({ pages: [], screens: [], designFolderId: 7 })],
])("rejects %s", (_name, text) => {
  expect(() => readEntryDocumentData(entryPage(text))).toThrow("Run access-design build again");
});
