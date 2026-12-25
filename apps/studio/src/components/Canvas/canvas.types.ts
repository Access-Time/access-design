import type { ScreenRecord } from "@access-design/shared/snapshot";
import type { DesignChangeFeed } from "../../lib/designChangeFeed";
import type { DesignFiles, ScreenLink } from "../../rendering";
import type { PanelSpace } from "./view";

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
export type ViewRequest = ViewTarget & { id: number };

/** What a view shows: every shown screen, or one focused screen. */
export type ViewTarget = { kind: "fit" } | { kind: "focus"; path: string };

export interface CanvasProps {
  screens: readonly ScreenRecord[];
  changes: DesignChangeFeed;
  files: DesignFiles;
  focusedScreen: string | null;
  viewRequest: ViewRequest;
  panel: PanelSpace;
  onClearFocus(): void;
  onFollowScreenLink(link: ScreenLink): void;
  message?: CanvasMessage;
}

