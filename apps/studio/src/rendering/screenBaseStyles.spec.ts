import { expect, test } from "vitest";
import { screenAttribute } from "./screenAttribute";
import { installScreenBaseStyles } from "./screenBaseStyles";

test("installs the base sheet once, before sheets that were adopted earlier, so author layers override the defaults", ({ onTestFinished }) => {
  // An author layer adopted before Studio installs its defaults.
  const author = new CSSStyleSheet();
  author.replaceSync("@layer design { ad-body { margin: 3px; } }");
  document.adoptedStyleSheets = [author];
  const screen = document.createElement("div");
  screen.setAttribute(screenAttribute, "screens/home.html");
  const html = document.createElement("ad-html");
  const body = document.createElement("ad-body");
  html.append(body);
  screen.append(html);
  document.body.append(screen);
  onTestFinished(() => {
    document.adoptedStyleSheets = [];
    screen.remove();
  });

  installScreenBaseStyles();
  installScreenBaseStyles();

  expect(document.adoptedStyleSheets).toHaveLength(2);
  expect(document.adoptedStyleSheets[1]).toBe(author);
  expect(getComputedStyle(screen).position).toBe("relative");
  expect(getComputedStyle(html).display).toBe("flow-root");
  expect(getComputedStyle(body).marginTop).toBe("3px");
});
