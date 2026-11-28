import { afterEach, expect, test, vi } from "vitest";
import { designPathOf, designResourceUrl } from "./designResourceUrl";

afterEach(() => vi.unstubAllGlobals());
test("round trips design paths with spaces, Unicode, hashes and query characters", () => {
  vi.stubGlobal("window", { location: { href: "http://localhost:3000/studio/" } });
  const path = "screens/café/a #?.html";
  const url = designResourceUrl(path);
  expect(url.hash).toBe(""); expect(url.search).toBe("");
  expect(designPathOf(url)).toBe(path);
  expect(designPathOf(new URL(url.pathname, "http://other.test"))).toBeUndefined();
  expect(designPathOf(new URL("http://localhost:3000/outside/a.html"))).toBeUndefined();
  expect(designPathOf(new URL("%ZZ", designResourceUrl("screens/")))).toBeUndefined();
});
