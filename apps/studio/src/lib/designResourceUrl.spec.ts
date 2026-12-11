import { afterEach, expect, test, vi } from "vitest";
import { designPathOf, designResourceUrl } from "./designResourceUrl";

afterEach(() => vi.unstubAllGlobals());
const stubPage = (url: string): void => { vi.stubGlobal("document", { baseURI: url }); };

test("round trips design paths with spaces, Unicode, hashes and query characters", () => {
  stubPage("http://localhost:3000/studio/");
  const path = "screens/café/a #?.html";
  const url = designResourceUrl(path);
  expect(url.hash).toBe(""); expect(url.search).toBe("");
  expect(designPathOf(url)).toBe(path);
  expect(designPathOf(new URL(url.pathname, "http://other.test"))).toBeUndefined();
  expect(designPathOf(new URL("http://localhost:3000/outside/a.html"))).toBeUndefined();
  expect(designPathOf(new URL("%ZZ", designResourceUrl("screens/")))).toBeUndefined();
});

test("uses the folder of the entry document as the design folder, at any hosting path", () => {
  stubPage("https://example.test/team/designs/index.html");
  const url = designResourceUrl("screens/café/a #?.html");
  expect(url.href).toBe("https://example.test/team/designs/screens/caf%C3%A9/a%20%23%3F.html");
  expect(designPathOf(url)).toBe("screens/café/a #?.html");
  expect(designPathOf(new URL("https://example.test/team/designs/shared/theme.css"))).toBe("shared/theme.css");
  expect(designPathOf(new URL("https://example.test/team/other/theme.css"))).toBeUndefined();
});

test("an encoded separator names no design file, so it is never tracked as the file in a subfolder", () => {
  stubPage("https://example.test/team/designs/");
  expect(designPathOf(new URL("https://example.test/team/designs/shared/theme.css"))).toBe("shared/theme.css");
  for (const encoded of ["shared%2Ftheme.css", "shared%2ftheme.css"]) {
    expect(designPathOf(new URL(`https://example.test/team/designs/${encoded}`)), encoded).toBeUndefined();
  }
  expect(designPathOf(new URL("https://example.test/team/designs/100%25.css"))).toBe("100%.css");
  // An encoded backslash is a character of one name, as a POSIX file name can hold it.
  expect(designPathOf(new URL("https://example.test/team/designs/shared%5Ctheme.css"))).toBe("shared\\theme.css");
});

const designs = "https://example.test/team/designs/";

test.each([
  ["the folder URL", designs, designs],
  ["the folder URL without a trailing slash", "https://example.test/team/designs", designs],
  ["the entry document", "https://example.test/team/designs/index.html", designs],
  ["a URL with a query and a fragment", "https://example.test/team/designs?from=pr#top", designs],
  ["a folder name with a dot", "https://example.test/team/designs.v2", "https://example.test/team/designs.v2/"],
  ["the domain root", "https://example.test", "https://example.test/"],
  ["the entry document at the domain root", "https://example.test/index.html", "https://example.test/"],
])("finds the design folder from %s", (_name, pageUrl, folder) => {
  stubPage(pageUrl);
  expect(designResourceUrl("screens/home.html").href).toBe(`${folder}screens/home.html`);
  expect(designPathOf(new URL(`${folder}shared/theme.css`))).toBe("shared/theme.css");
});
