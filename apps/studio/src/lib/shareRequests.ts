/**
 * Shares the result of `read` between callers that ask for the same URL, so a
 * file that many screens use is requested once. A resource is the URL without
 * its query. Only its latest URL, such as a new `ad-v` version, is kept. A
 * failed request is not kept, so the next caller requests it again.
 */
export function shareRequests<T>(read: (url: URL) => Promise<T>): (url: URL) => Promise<T> {
  const requests = new Map<string, { href: string; result: Promise<T> }>();
  return (url) => {
    const resource = url.origin + url.pathname;
    const known = requests.get(resource);
    if (known?.href === url.href) return known.result;
    const request = { href: url.href, result: read(url) };
    requests.set(resource, request);
    request.result.catch(() => {
      if (requests.get(resource) === request) requests.delete(resource);
    });
    return request.result;
  };
}
