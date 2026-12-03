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

test("reads the embedded text and asset URLs of an exported entry document", () => {
  const exported = {
    ...entryData,
    embeddedFiles: { text: { "screens/a.html": "<p>Home</p>" }, assets: { "mark.svg": "data:image/svg+xml;base64,PHN2Zy8+" } },
  };
  expect(readEntryDocumentData(entryPage(JSON.stringify(exported)))).toEqual(exported);
});

test.each([
  ["a page without a data element", null],
  ["text that is not JSON", "{"],
  ["a snapshot without screen names", JSON.stringify({ pages: [], screens: [{ path: "screens/a.html", page: "" }] })],
  ["a missing page list", JSON.stringify({ screens: [] })],
  ["an invalid live revision", JSON.stringify({ pages: [], screens: [], live: { instanceId: "a" } })],
  ["a design folder ID that is not a string", JSON.stringify({ pages: [], screens: [], designFolderId: 7 })],
  ["an invalid export asset", JSON.stringify({ ...entryData, embeddedFiles: { text: {}, assets: { "mark.svg": 1 } } })],
  ["an export with a live revision", JSON.stringify({ ...entryData, embeddedFiles: { text: {}, assets: {} }, live: { instanceId: "a", revision: 0 } })],
])("rejects %s", (_name, text) => {
  expect(() => readEntryDocumentData(entryPage(text))).toThrow("Run access-design build again");
});
