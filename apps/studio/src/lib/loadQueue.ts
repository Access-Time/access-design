export interface LoadQueue {
  /**
   * Runs `load` when fewer than the limit of loads are running. If `signal`
   * aborts before the load starts, the load does not run and the result
   * rejects with the abort reason.
   */
  run<T>(load: () => Promise<T>, signal?: AbortSignal): Promise<T>;
}

/** Runs at most `limit` loads at a time, in the order they were queued. */
export function createLoadQueue(limit: number): LoadQueue {
  let running = 0;
  const waiting: (() => void)[] = [];

  const next = (): void => {
    running -= 1;
    waiting.shift()?.();
  };

  return {
    run<T>(load: () => Promise<T>, signal?: AbortSignal): Promise<T> {
      return new Promise<T>((resolve, reject) => {
        const start = (): void => {
          signal?.removeEventListener("abort", cancel);
          running += 1;
          // An async wrapper turns a synchronous throw into a rejection, so the place is freed.
          (async () => load())().then(resolve, reject).finally(next);
        };
        const cancel = (): void => {
          const index = waiting.indexOf(start);
          if (index !== -1) waiting.splice(index, 1);
          reject(signal?.reason);
        };
        if (signal?.aborted) {
          reject(signal.reason);
        } else if (running < limit) {
          start();
        } else {
          signal?.addEventListener("abort", cancel, { once: true });
          waiting.push(start);
        }
      });
    },
  };
}
