import { expect, test } from "vitest";
import { rewriteSelector } from "./rewriteSelector";

test.each([
  ["html > body", "ad-html > ad-body"],
  [":root, :scope .card", "[data-ad-root], [data-ad-root] .card"],
  ["HTML + BODY", "ad-html + ad-body"],
  [":is(html, body):not(:root)", ":is(ad-html, ad-body):not([data-ad-root])"],
  ['.html #body [title="html body :root"]', '.html #body [title="html body :root"]'],
  [":lang(html) body", ":lang(html) ad-body"],
  [".body-copy, html-panel", ".body-copy, html-panel"],
  ["body::before", "ad-body::before"],
])("rewrites selector %s without changing unrelated tokens", (input, output) => {
  expect(rewriteSelector(input)).toBe(output);
});
