import path from "node:path";
import { expect, test } from "vitest";
import { isInsideFolder } from "./isInsideFolder.js";

const folder = path.resolve("/work/.design");

test("accepts the folder itself and paths below it, including names that start with two dots", () => {
  for (const relative of ["", "screens", "screens/a.html", "..x.css", "...", "screens/..a/b.css", "a..", "./a/../b"]) {
    expect(isInsideFolder(folder, path.join(folder, relative)), relative).toBe(true);
  }
});

test("rejects the parent folder, paths that leave the folder, and sibling folders with the same prefix", () => {
  for (const candidate of [
    path.join(folder, ".."),
    path.join(folder, "..", "x"),
    path.join(folder, "screens", "..", "..", "x.css"),
    `${folder}..x`,
    `${folder}-other${path.sep}a.css`,
    path.resolve("/"),
    path.resolve("/etc/hosts"),
  ]) {
    expect(isInsideFolder(folder, candidate), candidate).toBe(false);
  }
});
