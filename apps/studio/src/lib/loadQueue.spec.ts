import { expect, test } from "vitest";
import { deferred } from "../test/async";
import { createLoadQueue } from "./loadQueue";

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

test("runs at most the limit of loads at a time, in the order they were queued", async () => {
  const queue = createLoadQueue(2);
  const loads = [deferred<string>(), deferred<string>(), deferred<string>(), deferred<string>()];
  const started: number[] = [];
  const results = loads.map((load, index) => queue.run(() => {
    started.push(index);
    return load.promise;
  }));
  await settle();
  expect(started).toEqual([0, 1]);
  loads[1]?.resolve("b");
  expect(await results[1]).toBe("b");
  await settle();
  expect(started).toEqual([0, 1, 2]);
  loads[0]?.reject(new Error("failed"));
  await expect(results[0]).rejects.toThrow("failed");
  await settle();
  expect(started).toEqual([0, 1, 2, 3]);
});

test("a load whose signal aborts while it waits does not start, and frees no extra place", async () => {
  const queue = createLoadQueue(1);
  const first = deferred<string>();
  const started: string[] = [];
  const running = queue.run(() => {
    started.push("first");
    return first.promise;
  });
  const controller = new AbortController();
  const skipped = queue.run(async () => {
    started.push("skipped");
  }, controller.signal);
  const last = queue.run(async () => {
    started.push("last");
  });
  controller.abort(new Error("stopped"));
  await expect(skipped).rejects.toThrow("stopped");
  await settle();
  expect(started).toEqual(["first"]);
  first.resolve("done");
  await running;
  await last;
  expect(started).toEqual(["first", "last"]);
});

test("a load with an aborted signal does not start", async () => {
  const queue = createLoadQueue(1);
  const controller = new AbortController();
  controller.abort(new Error("stopped"));
  let started = false;
  await expect(queue.run(async () => {
    started = true;
  }, controller.signal)).rejects.toThrow("stopped");
  expect(started).toBe(false);
});

test("a load that throws at once still frees its place", async () => {
  const queue = createLoadQueue(1);
  await expect(queue.run(() => {
    throw new Error("broken");
  })).rejects.toThrow("broken");
  expect(await queue.run(async () => "next")).toBe("next");
});
