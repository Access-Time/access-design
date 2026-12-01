import { entryDocumentDataId, type EntryDocumentData } from "@access-design/shared/entryDocument";

export const entryData: EntryDocumentData = {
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
