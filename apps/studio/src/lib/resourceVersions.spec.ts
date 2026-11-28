import { expect, test } from "vitest";
import { ResourceVersions } from "./resourceVersions";

test("versions exact resources and changed ancestors while preserving unrelated caches", () => {
  const versions = new ResourceVersions();
  expect(versions.versionOf("screens/a.html")).toBe(0);
  versions.record(["SCREENS/Café.html"]);
  expect(versions.versionOf("screens/Cafe\u0301.html")).toBe(1);
  expect(versions.versionOf("screens/a.html")).toBe(0);
  versions.record(["screens"]);
  expect(versions.versionOf("screens/a.html")).toBe(2);
  expect(versions.versionOf("screens-extra/a.html")).toBe(0);
  versions.record("all");
  expect(versions.versionOf("assets/a.css")).toBe(3);
  versions.record(["assets/a.css"]);
  expect(versions.versionOf("assets/a.css")).toBe(4);
  expect(versions.versionOf("screens/Café.html")).toBe(3);
});
