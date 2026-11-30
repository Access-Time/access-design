import { afterEach, expect, test, vi } from "vitest";
import { staticCanvasData } from "./staticCanvas";
import { staticData, stubStaticDocument } from "../test/staticCanvas";

afterEach(() => vi.unstubAllGlobals());

test("finds no static data outside a browser or in the live Studio page", () => {
  expect(staticCanvasData()).toBeUndefined();
  vi.stubGlobal("document", { baseURI: "http://localhost/", getElementById: () => null });
  expect(staticCanvasData()).toBeUndefined();
});

test("reads the data of a static entry document", () => {
  stubStaticDocument("http://example.test/designs/");
  expect(staticCanvasData()).toEqual(staticData);
});

test.each([
  ["text that is not JSON", "{"],
  ["a snapshot without screen metadata", JSON.stringify({ pages: [], screens: [{ path: "screens/a.html", page: "" }] })],
  ["metadata with an invalid size", JSON.stringify({ pages: [], screens: [{ path: "screens/a.html", page: "", metadata: { name: "A", size: { width: 0 }, diagnostics: [] } }] })],
  ["a missing page list", JSON.stringify({ screens: [] })],
])("rejects %s", (_name, text) => {
  stubStaticDocument("http://example.test/", text);
  expect(() => staticCanvasData()).toThrow("Run access-design build again");
});
