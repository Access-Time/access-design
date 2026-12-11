import { expect, test } from "vitest";
import { readEntryDocumentData } from "./entryDocumentData";
import { entryData, entryPage } from "../test/entryDocument";

const live = { ...entryData, kind: "live", live: { instanceId: "a", revision: 3 }, designFolderId: "3f2a" };
const embeddedFiles = { text: { "screens/a.html": "<p>Home</p>" }, assets: { "mark.svg": "data:image/svg+xml;base64,PHN2Zy8+" } };
const exported = { ...entryData, kind: "export", embeddedFiles };

test("reads the data of a built entry document", () => {
  expect(readEntryDocumentData(entryPage())).toEqual(entryData);
});

test("reads the data of a live entry document, with a read error", () => {
  expect(readEntryDocumentData(entryPage(JSON.stringify(live)))).toEqual(live);
  const failed = { ...live, pages: [], screens: [], live: { instanceId: "a", revision: 0, readError: "EACCES" } };
  expect(readEntryDocumentData(entryPage(JSON.stringify(failed)))).toEqual(failed);
});

test("reads the embedded text and asset URLs of an exported entry document", () => {
  expect(readEntryDocumentData(entryPage(JSON.stringify(exported)))).toEqual(exported);
});

const { kind: _kind, ...withoutKind } = entryData;

test.each([
  ["a page without a data element", null],
  ["text that is not JSON", "{"],
  ["data without a kind", JSON.stringify(withoutKind)],
  ["an unknown kind", JSON.stringify({ ...entryData, kind: "preview" })],
  ["a snapshot without screen names", JSON.stringify({ kind: "static", pages: [], screens: [{ path: "screens/a.html", page: "" }] })],
  ["a missing page list", JSON.stringify({ kind: "static", screens: [] })],
  ["a live document without a revision", JSON.stringify({ ...live, live: undefined })],
  ["an invalid live revision", JSON.stringify({ ...live, live: { instanceId: "a" } })],
  ["a live document without a design folder ID", JSON.stringify({ ...live, designFolderId: undefined })],
  ["a design folder ID that is not a string", JSON.stringify({ ...live, designFolderId: 7 })],
  ["a built document with a live revision", JSON.stringify({ ...entryData, live: live.live })],
  ["a built document with embedded files", JSON.stringify({ ...entryData, embeddedFiles })],
  ["an export without embedded files", JSON.stringify({ ...exported, embeddedFiles: undefined })],
  ["an invalid export asset", JSON.stringify({ ...exported, embeddedFiles: { text: {}, assets: { "mark.svg": 1 } } })],
  ["an export with a live revision", JSON.stringify({ ...exported, live: { instanceId: "a", revision: 0 } })],
  ["a live document with embedded files", JSON.stringify({ ...live, embeddedFiles })],
])("rejects %s", (_name, text) => {
  expect(() => readEntryDocumentData(entryPage(text))).toThrow("Run access-design build again");
});
