import { vi } from "vitest";
import { staticCanvasDataId, type StaticCanvasData } from "@access-design/shared/staticCanvas";

export const staticData: StaticCanvasData = {
  pages: [{ path: "booking" }, { path: "empty" }],
  screens: [
    { path: "screens/booking/a #.html", page: "booking", metadata: { name: "Choose", size: { width: 390 }, diagnostics: [] } },
  ],
};

/** Stubs the page as a static entry document at `url` whose data element holds `text`. */
export function stubStaticDocument(url: string, text: string = JSON.stringify(staticData)): void {
  vi.stubGlobal("window", { location: { href: url } });
  vi.stubGlobal("document", {
    baseURI: url,
    getElementById: (id: string) => (id === staticCanvasDataId ? { textContent: text } : null),
  });
}
