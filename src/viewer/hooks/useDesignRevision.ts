import { useEffect, useState } from "react";
import { designEventsPath } from "../../design/snapshot";

/**
 * Returns the latest design-folder revision from the local process. It starts
 * at 0 and increases after files change. `EventSource` reconnects by itself.
 */
export function useDesignRevision(): number {
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    const events = new EventSource(designEventsPath.slice(1));
    events.onmessage = (event: MessageEvent<unknown>) => {
      const next = readRevision(event.data);
      if (next !== undefined) setRevision((current) => Math.max(current, next));
    };
    return () => events.close();
  }, []);
  return revision;
}

function readRevision(data: unknown): number | undefined {
  if (typeof data !== "string") return undefined;
  try {
    const parsed: unknown = JSON.parse(data);
    if (typeof parsed === "object" && parsed !== null && "revision" in parsed && typeof parsed.revision === "number") {
      return parsed.revision;
    }
  } catch {
    // Ignore malformed events; the next change sends a full revision again.
  }
  return undefined;
}
