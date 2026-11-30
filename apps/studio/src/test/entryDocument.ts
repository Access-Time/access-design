import { entryDocumentDataId, type EntryDocumentData } from "@access-design/shared/entryDocument";

export const entryData: EntryDocumentData = {
  pages: [{ path: "booking" }, { path: "empty" }],
  screens: [
    { path: "screens/booking/a #.html", page: "booking", metadata: { name: "Choose", size: { width: 390 }, diagnostics: [] } },
  ],
};

/** A page whose data element holds `text`, or a page without one when `text` is `null`. */
export function entryPage(text: string | null = JSON.stringify(entryData)): Document {
  const page = { getElementById: (id: string) => (id === entryDocumentDataId && text !== null ? { textContent: text } : null) };
  return page as unknown as Document;
}
