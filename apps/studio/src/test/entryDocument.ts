import { entryDocumentDataId, type StaticEntryDocumentData } from "@access-design/shared/entryDocument";

/** The data of a built entry document. */
export const entryData: StaticEntryDocumentData = {
  kind: "static",
  pages: [{ path: "booking" }, { path: "empty" }],
  screens: [
    { path: "screens/booking/a #.html", page: "booking", name: "Choose" },
  ],
};

/** A page at `pathname` and `hash` whose data element holds `text`, or a page without one when `text` is `null`. */
export function entryPage(text: string | null = JSON.stringify(entryData), pathname = "/", hash = ""): Document {
  const page = {
    location: { pathname, hash },
    getElementById: (id: string) => (id === entryDocumentDataId && text !== null ? { textContent: text } : null),
  };
  return page as unknown as Document;
}
