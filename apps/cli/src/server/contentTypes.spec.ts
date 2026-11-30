import { expect, test } from "vitest";
import { contentTypeFor, hasKnownContentType } from "./contentTypes.js";

test("knows a file name by its last extension, without case", () => {
  for (const filePath of ["shared/theme.css", "screens/Hero.PNG", "fonts/brand.woff2", "screens/home.html"]) {
    expect(hasKnownContentType(filePath)).toBe(true);
  }
  for (const filePath of ["screens/booking", "assets/model.glb", "shared/theme.css.map", "assets/.png", "screens/home."]) {
    expect(hasKnownContentType(filePath)).toBe(false);
  }
});

test.each([
  ["screens/home.html", "text/html; charset=utf-8"],
  ["shared/theme.css", "text/css; charset=utf-8"],
  ["assets/app.js", "text/javascript; charset=utf-8"],
  ["data/screens.json", "application/json; charset=utf-8"],
  ["assets/logo.svg", "image/svg+xml"],
  ["assets/photo.png", "image/png"],
  ["assets/photo.jpg", "image/jpeg"],
  ["assets/photo.jpeg", "image/jpeg"],
  ["assets/loader.gif", "image/gif"],
  ["assets/photo.webp", "image/webp"],
  ["assets/photo.avif", "image/avif"],
  ["favicon.ico", "image/x-icon"],
  ["fonts/brand.woff2", "font/woff2"],
  ["fonts/brand.woff", "font/woff"],
  ["fonts/brand.ttf", "font/ttf"],
  ["fonts/brand.otf", "font/otf"],
  ["notes/readme.txt", "text/plain; charset=utf-8"],
])("serves %s as %s", (filePath, contentType) => {
  expect(contentTypeFor(filePath)).toBe(contentType);
});

test("matches extensions without case and only by the last extension", () => {
  expect(contentTypeFor("screens/HOME.HTML")).toBe("text/html; charset=utf-8");
  expect(contentTypeFor("assets/Photo.JpEg")).toBe("image/jpeg");
  expect(contentTypeFor("shared/theme.css.map")).toBe("application/octet-stream");
  expect(contentTypeFor("screens/archive.html.bak")).toBe("application/octet-stream");
});

test("serves unknown, missing, and dot-file extensions as binary data", () => {
  for (const filePath of ["assets/model.glb", "assets/LICENSE", "assets/.html", "screens/home.", "html"]) {
    expect(contentTypeFor(filePath)).toBe("application/octet-stream");
  }
});
