import { expect, test, vi } from "vitest";
import { deferred } from "../test/async";
import { shareRequests } from "./shareRequests";

const theme = (version: number) => new URL(`http://localhost/design/shared/theme.css?ad-v=${version}`);

test("shares one request for each URL between callers, during and after the request", async () => {
  const response = deferred<string>();
  const read = vi.fn((_url: URL) => response.promise);
  const shared = shareRequests(read);
  const first = shared(theme(0));
  const second = shared(theme(0));
  response.resolve("body {}");
  expect(await first).toBe("body {}");
  expect(await second).toBe("body {}");
  expect(await shared(theme(0))).toBe("body {}");
  expect(read).toHaveBeenCalledTimes(1);
});

test("a new version of a resource replaces the earlier request; other resources stay apart", async () => {
  const read = vi.fn(async (url: URL) => url.href);
  const shared = shareRequests(read);
  expect(await shared(theme(0))).toBe(theme(0).href);
  expect(await shared(theme(1))).toBe(theme(1).href);
  expect(await shared(new URL("http://localhost/design/shared/theme-dark.css?ad-v=1"))).toBe("http://localhost/design/shared/theme-dark.css?ad-v=1");
  expect(await shared(theme(1))).toBe(theme(1).href);
  expect(read).toHaveBeenCalledTimes(3);
  // Only the latest version is kept.
  await shared(theme(0));
  expect(read).toHaveBeenCalledTimes(4);
});

test("a failed request is not kept, so the next caller requests again", async () => {
  const read = vi.fn().mockRejectedValueOnce(new Error("Could not load shared/theme.css.")).mockResolvedValueOnce("body {}");
  const shared = shareRequests(read);
  await expect(shared(theme(0))).rejects.toThrow("Could not load shared/theme.css.");
  expect(await shared(theme(0))).toBe("body {}");
  expect(read).toHaveBeenCalledTimes(2);
});

test("a failure of a replaced request does not remove the newer one", async () => {
  const old = deferred<string>();
  const read = vi.fn().mockReturnValueOnce(old.promise).mockResolvedValue("new");
  const shared = shareRequests(read);
  const oldResult = shared(theme(0));
  expect(await shared(theme(1))).toBe("new");
  old.reject(new Error("offline"));
  await expect(oldResult).rejects.toThrow("offline");
  expect(await shared(theme(1))).toBe("new");
  expect(read).toHaveBeenCalledTimes(2);
});
