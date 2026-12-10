import type { ScreenRecord } from "@access-design/shared/snapshot";
import type { DesignChangeFeed } from "../../lib/designChangeFeed";
import type { ScreenLinkTarget } from "../../rendering";

export interface CanvasMessage {
  title: string;
  detail?: string;
  alert?: boolean;
}

/**
 * A request to change the view once the shown screens have their final sizes.
 * Each new `id` is applied once. Other updates, such as a screen changing size,
 * do not change the view.
 */
export type ViewRequest = { id: number; kind: "fit" } | { id: number; kind: "focus"; path: string };

export interface CanvasProps {
  screens: readonly ScreenRecord[];
  changes: DesignChangeFeed;
  focusedScreen: string | null;
  viewRequest: ViewRequest;
  panelOpen: boolean;
  /** Where the "Show links" choice is stored. Without a key, it lasts only for this visit. */
  showScreenLinksKey?: string;
  onClearFocus(): void;
  onFollowScreenLink(link: ScreenLinkTarget): void;
  message?: CanvasMessage;
}

