import { afterEach, expect, test } from "vitest";
import { showWorldTransform } from "./worldTransform";

afterEach(() => document.body.replaceChildren());

function world(): HTMLElement {
  const element = document.createElement("div");
  document.body.append(element);
  return element;
}

test("shows the transform without writing a style attribute that design selectors can see", () => {
  const element = world();
  const shown = showWorldTransform(element, "translate(10px, 20px) scale(0.5)");
  expect(getComputedStyle(element).transform).toBe("matrix(0.5, 0, 0, 0.5, 10, 20)");
  shown.show("translate(-4px, 0px) scale(2)");
  expect(getComputedStyle(element).transform).toBe("matrix(2, 0, 0, 2, -4, 0)");
  expect(element.hasAttribute("style")).toBe(false);
});

test("composites the world only while it moves", () => {
  const element = world();
  const shown = showWorldTransform(element, "none");
  expect(getComputedStyle(element).willChange).toBe("auto");
  shown.setMoving(true);
  expect(getComputedStyle(element).willChange).toBe("transform");
  shown.setMoving(false);
  expect(getComputedStyle(element).willChange).toBe("auto");
  expect(element.hasAttribute("style")).toBe(false);
});

test("stopping removes the transform and the compositing hint", () => {
  const element = world();
  const sheets = document.adoptedStyleSheets.length;
  const shown = showWorldTransform(element, "scale(2)");
  shown.setMoving(true);
  shown.stop();
  expect(getComputedStyle(element).transform).toBe("none");
  expect(getComputedStyle(element).willChange).toBe("auto");
  expect(document.adoptedStyleSheets).toHaveLength(sheets);
});
