import { useLayoutEffect, useState } from "react";
import type { DesignChangeFeed } from "../../lib/designChangeFeed";
import {
  loadingFrame,
  watchScreenFrame,
  type FrameArrangementMetadataReport,
  type FrameSizeReport,
  type FrameState,
} from "./watchScreenFrame";

export function useScreenFrame(
  path: string,
  changes: DesignChangeFeed,
  onFrameSize?: FrameSizeReport,
  onArrangementMetadata?: FrameArrangementMetadataReport,
): FrameState {
  const [state, setState] = useState<FrameState>(loadingFrame);
  // A layout effect, so a frame that leaves the canvas withdraws its size before the next paint.
  useLayoutEffect(
    () => watchScreenFrame(path, changes, { onState: setState, onFrameSize, onArrangementMetadata }),
    [path, changes, onFrameSize, onArrangementMetadata],
  );
  return state;
}
