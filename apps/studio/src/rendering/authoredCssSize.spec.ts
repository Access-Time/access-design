import { afterEach, expect, test } from "vitest";
import { readAuthoredCssSize } from "./authoredCssSize";

afterEach(() => document.body.replaceChildren());

function screen(html: string): HTMLElement {
  const element = document.createElement("div");
  element.innerHTML = html;
  document.body.append(element);
  return element;
}

test("reads each axis from the root first and from the body second", () => {
  expect(readAuthoredCssSize(screen(`
    <ad-html style="width: 400px"><ad-body style="width: 300px; height: 500px"></ad-body></ad-html>
  `))).toEqual({ width: 400, height: 500 });
  expect(readAuthoredCssSize(screen(`
    <ad-html style="height: 900px"><ad-body style="width: 320px; height: 500px"></ad-body></ad-html>
  `))).toEqual({ width: 320, height: 900 });
});

test("reads computed lengths in other absolute units as pixels", () => {
  expect(readAuthoredCssSize(screen('<ad-html style="width: 25rem; height: 3in"><ad-body></ad-body></ad-html>')))
    .toEqual({ width: 400, height: 288 });
});

test.each(["auto", "50%", "calc(100% - 10px)", "min-content", "fit-content", "0px"])(
  "treats %s as no authored size and falls through to the body",
  (value) => {
    expect(readAuthoredCssSize(screen(`
      <ad-html style="width: ${value}; height: ${value}"><ad-body style="height: 600px"></ad-body></ad-html>
    `))).toEqual({ height: 600 });
  },
);

test("reads only the root and body of the screen", () => {
  expect(readAuthoredCssSize(screen("<p>No root</p>"))).toEqual({});
  expect(readAuthoredCssSize(screen(`
    <ad-html><section><ad-body style="width: 300px"></ad-body></section></ad-html>
  `))).toEqual({});
});
