import { useEffect, useState } from "react";
import type { EntryDocumentData } from "@access-design/shared/entryDocument";
import { createDesignChangeFeed, type DesignChangeFeed } from "../lib/designChangeFeed";

/** Follows the design folder from the data of the entry document. The feed is stable for the life of the Studio page. */
export function useDesignChanges(start: EntryDocumentData): DesignChangeFeed {
  const [stream] = useState(() => createDesignChangeFeed(start));
  useEffect(() => stream.connect(), [stream]);
  return stream.feed;
}
