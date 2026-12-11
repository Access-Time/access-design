import { useLayoutEffect, useState } from "react";
import type { DesignChangeFeed } from "../../lib/designChangeFeed";
import type { DesignFiles } from "../../rendering";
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
  files: DesignFiles,
  onFrameSize?: FrameSizeReport,
  onArrangementMetadata?: FrameArrangementMetadataReport,
): FrameState {
  const [state, setState] = useState<FrameState>(loadingFrame);
  // A layout effect, so a frame that leaves the canvas withdraws its size before the next paint.
  useLayoutEffect(
    () => watchScreenFrame(path, changes, files, { onState: setState, onFrameSize, onArrangementMetadata }),
    [path, changes, files, onFrameSize, onArrangementMetadata],
  );
  return state;
}
