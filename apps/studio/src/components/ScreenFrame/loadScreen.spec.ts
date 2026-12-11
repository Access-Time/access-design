import { expect, test } from "vitest";
import { memoryDesignFiles } from "../../test/memoryDesignFiles";
import { loadScreen } from "./loadScreen";

test("prepares the screen from the given design files", async () => {
  const memory = memoryDesignFiles({ "screens/one.html": "<title>One</title><p>One</p>" });
  const prepared = await loadScreen("screens/one.html", memory.files, new AbortController().signal);
  expect(prepared.name).toBe("One");
  expect(memory.requested()).toEqual(["screens/one.html"]);
});

test("a load whose signal is aborted does not start", async () => {
  const memory = memoryDesignFiles({ "screens/three.html": "<p>Three</p>" });
  const controller = new AbortController();
  controller.abort(new Error("stopped"));
  await expect(loadScreen("screens/three.html", memory.files, controller.signal)).rejects.toThrow("stopped");
  expect(memory.requested()).toEqual([]);
});
