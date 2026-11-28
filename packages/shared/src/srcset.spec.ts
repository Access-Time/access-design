import { expect, test } from "vitest";
import { srcsetReferences } from "./srcset.js";

test("finds URL spans without treating embedded commas or descriptor parentheses as separators", () => {
  const input = " ,data:image/png;base64,AAAA 1x, image,a.png 2x, b.png, c.png 3x";
  const references = srcsetReferences(input);
  expect(references.map(({ url }) => url)).toEqual(["data:image/png;base64,AAAA", "image,a.png", "b.png", "c.png"]);
  for (const { url, start, end } of references) expect(input.slice(start, end)).toBe(url);
  expect(srcsetReferences("a.png fn(1, 2), b.png 2x").map(({ url }) => url)).toEqual(["a.png", "b.png"]);
  expect(srcsetReferences(" , ")).toEqual([]);
});
