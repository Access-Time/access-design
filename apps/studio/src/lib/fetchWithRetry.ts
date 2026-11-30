/** Milliseconds to wait before each new try. */
const retryDelays = [250, 750, 1500];

/**
 * Fetches like `fetch`, but tries again after a network error. Chrome can
 * refuse requests in a large burst (`net::ERR_INSUFFICIENT_RESOURCES`) even
 * when the server is fine. An HTTP error response and an aborted request are
 * returned or rejected at once.
 */
export async function fetchWithRetry(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  for (const delay of retryDelays) {
    try {
      return await fetch(input, init);
    } catch (error) {
      if (init?.signal?.aborted) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
  return fetch(input, init);
}
