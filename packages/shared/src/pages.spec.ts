import { expect, test } from "vitest";
import { comparePaths, isInPage, pageName, pageTitle, readableName } from "./pages.js";

test("path order puts parents before descendants and keeps each subtree together", () => {
  const paths = ["library", "booking-flow", "booking/mobile/confirm", "booking/a", "booking", "booking/mobile"];

  expect(paths.sort(comparePaths)).toStrictEqual([
    "booking",
    "booking/a",
    "booking/mobile",
    "booking/mobile/confirm",
    "booking-flow",
    "library",
  ]);
});

test("path order uses code units rather than locale or case folding", () => {
  expect(["école", "booking", "Åland", "zebra", "Booking"].sort(comparePaths)).toStrictEqual([
    "Booking", "booking", "zebra", "Åland", "école",
  ]);
});

test("equal paths compare equally, including the root page", () => {
  expect(comparePaths("booking/mobile", "booking/mobile")).toBe(0);
  expect(comparePaths("", "")).toBe(0);
  expect(comparePaths("", "booking")).toBeLessThan(0);
  expect(comparePaths("booking", "")).toBeGreaterThan(0);
});

test("a page filter includes its own screens and all nested pages", () => {
  expect(isInPage("booking", "booking")).toBe(true);
  expect(isInPage("booking/mobile", "booking")).toBe(true);
  expect(isInPage("booking/mobile/confirm", "booking")).toBe(true);
});

test("a page filter excludes siblings, ancestors, and similar path prefixes", () => {
  expect(isInPage("library", "booking")).toBe(false);
  expect(isInPage("booking-flow", "booking")).toBe(false);
  expect(isInPage("booking/mobile-v2", "booking/mobile")).toBe(false);
  expect(isInPage("booking", "booking/mobile")).toBe(false);
  expect(isInPage("", "booking")).toBe(false);
});

test("the root page filter includes only root-level screens", () => {
  expect(isInPage("", "")).toBe(true);
  expect(isInPage("booking", "")).toBe(false);
  expect(isInPage("booking/mobile", "")).toBe(false);
});

test("page names use the final folder and page titles include the hierarchy", () => {
  expect(pageName("booking/mobile-v2")).toBe("Mobile v2");
  expect(pageTitle("booking/mobile-v2")).toBe("Booking / Mobile v2");
  expect(pageName("design_library")).toBe("Design library");
  expect(pageTitle("design_library")).toBe("Design library");
});

test("root page names and titles display Uncategorized", () => {
  expect(pageName("")).toBe("Uncategorized");
  expect(pageTitle("")).toBe("Uncategorized");
});

test("readable names replace separators and preserve existing capitalization", () => {
  expect(readableName("choose-a_space")).toBe("Choose a space");
  expect(readableName("myAPI_screen")).toBe("MyAPI screen");
  expect(readableName("mobile")).toBe("Mobile");
  expect(readableName("")).toBe("");
});
