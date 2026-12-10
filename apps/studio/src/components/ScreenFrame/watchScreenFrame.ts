import {
  fallbackScreenSize,
  type PartialScreenSize,
  type ArrangementMetadata,
  type ScreenAxis,
} from "@access-design/shared/screenMetadata";
import type { DesignChangeFeed } from "../../lib/designChangeFeed";
import { designResourceUrl, embeddedDesignUrl } from "../../lib/designResourceUrl";
import { followRead } from "../../lib/followRead";
import { knownScreenPaths } from "../../lib/knownScreenPaths";
import { markScreenLinkAvailability, ScreenLoadError, type PreparedScreen } from "../../rendering";
import { loadScreen, type LoadScreen } from "./loadScreen";

export interface FrameSize {
  width: number;
  height: number;
}

/**
 * Shows the screen in `host` until the returned function runs. The form fits a
 * React 19 ref callback. `null` shows nothing.
 */
export type AttachScreen = (host: HTMLElement | null) => () => void;

/** What a screen frame shows. Each change gives a new state object. */
export type FrameState =
  | { status: "loading" }
  | { status: "failed"; size: FrameSize; message: string }
  /**
   * `attach` belongs to the shown version: a new version gives a new function.
   * Until that version is attached, `size` does not include its authored CSS size.
   */
  | { status: "ready"; name: string; size: FrameSize; messages: readonly string[]; attach: AttachScreen };

/**
 * Receives only final sizes, so Fit uses stable bounds: the size of an attached
 * screen, or the fallback size of a failed one. `undefined` withdraws the size
 * when the frame stops.
 */
export type FrameSizeReport = (path: string, size: FrameSize | undefined) => void;

/**
 * Receives the arrangement metadata of the shown version when it changes.
 * `undefined` withdraws it when the frame stops.
 */
export type FrameArrangementMetadataReport = (path: string, metadata: ArrangementMetadata | undefined) => void;

export interface ScreenFrameListeners {
  onState(state: FrameState): void;
  onFrameSize?: FrameSizeReport;
  onArrangementMetadata?: FrameArrangementMetadataReport;
}

export const loadingFrame: FrameState = { status: "loading" };

const retainedVersionMessage = "Showing the last valid version of this screen.";

/**
 * The size of a screen frame. Each axis comes from screen metadata, then from
 * the authored CSS size, then from the fallback screen size. Give no argument
 * for a screen with no known size, such as one that failed to load.
 */
export function resolveFrameSize(metadata: PartialScreenSize = {}, css: PartialScreenSize = {}): FrameSize {
  const axis = (name: ScreenAxis): number => metadata[name] ?? css[name] ?? fallbackScreenSize[name];
  return { width: axis("width"), height: axis("height") };
}

type Version =
  | { status: "loading" }
  | { status: "failed"; message: string }
  /** `rejected` holds the problems of a newer version that did not replace `screen`. */
  | { status: "ready"; screen: PreparedScreen; rejected?: readonly string[] };

interface Mounted {
  screen: PreparedScreen;
  host: HTMLElement;
  cssSize: PartialScreenSize;
  remove(): void;
}

/**
 * Loads the screen at `path`, follows changes to the files it depends on, and
 * decides what its frame shows and which size it reports.
 *
 * Order of work, whatever order the caller attaches and detaches in:
 * - Attach: mount the screen, read its authored CSS size, publish the state, then report the size.
 * - New version: attach mounts it only after the earlier version is removed.
 *   A detach of an earlier version does not remove a later one.
 * - Stop: ignore later loads, remove the mounted screen, then withdraw the size.
 */
export function watchScreenFrame(
  path: string,
  changes: DesignChangeFeed,
  { onState, onFrameSize, onArrangementMetadata }: ScreenFrameListeners,
  load: LoadScreen = loadScreen,
): () => void {
  let version: Version = { status: "loading" };
  let mounted: Mounted | undefined;
  let attacher: { screen: PreparedScreen; attach: AttachScreen } | undefined;
  let reported: FrameSize | undefined;
  let reportedArrangementMetadata: ArrangementMetadata | undefined;
  let stopped = false;
  const loads = new AbortController();

  const unmount = (): void => {
    mounted?.remove();
    mounted = undefined;
  };

  // The data can change without a change to this screen, such as when a linked screen is removed.
  const markLinks = (): void => {
    if (mounted) markScreenLinkAvailability(mounted.host, knownScreenPaths(changes.data()));
  };
  const stopMarking = changes.subscribe(markLinks);

  const attachFor = (screen: PreparedScreen): AttachScreen => {
    if (attacher?.screen === screen) return attacher.attach;
    const attach: AttachScreen = (host) => {
      if (stopped || !host || version.status !== "ready" || version.screen !== screen) return () => {};
      unmount();
      const shown: Mounted = { screen, host, ...screen.mount(host) };
      mounted = shown;
      markLinks();
      publish();
      return () => {
        if (mounted === shown) unmount();
      };
    };
    attacher = { screen, attach };
    return attach;
  };

  const publish = (): void => {
    const state = frameState(version, mounted, attachFor);
    onState(state);
    if (version.status === "ready" && !sameArrangementMetadata(version.screen.arrangementMetadata, reportedArrangementMetadata)) {
      reportedArrangementMetadata = version.screen.arrangementMetadata;
      onArrangementMetadata?.(path, reportedArrangementMetadata);
    }
    const attached = version.status === "ready" && mounted?.screen === version.screen;
    const final = state.status === "loading" || (state.status === "ready" && !attached) ? undefined : state.size;
    if (final && (final.width !== reported?.width || final.height !== reported?.height)) {
      reported = final;
      onFrameSize?.(path, final);
    }
  };

  onState(loadingFrame);
  const { embeddedFiles } = changes;
  const read = followRead(changes, {
    watch: [path],
    load: () => load(designResourceUrl(path, embeddedFiles ? embeddedDesignUrl : undefined), path, changes.versionOf, loads.signal, embeddedFiles),
    loaded(screen, watched) {
      version = acceptVersion(version, screen);
      publish();
      // A rejected version leaves the earlier one on screen, so its files still matter.
      return screen.diagnostics.length > 0 ? [...watched, ...screen.dependencies] : screen.dependencies;
    },
    failed(error, watched) {
      version = acceptFailure(version, error instanceof Error ? error.message : String(error));
      publish();
      // Also watch the files found before the failure, so that a fix to a file that failed to load starts a new load.
      return error instanceof ScreenLoadError ? [...watched, ...error.dependencies] : watched;
    },
  });

  return () => {
    stopped = true;
    loads.abort(new Error("The screen frame stopped."));
    read.stop();
    stopMarking();
    unmount();
    onFrameSize?.(path, undefined);
    if (reportedArrangementMetadata) onArrangementMetadata?.(path, undefined);
  };
}

function sameArrangementMetadata(a: ArrangementMetadata, b: ArrangementMetadata | undefined): boolean {
  return (
    b !== undefined &&
    a.row === b.row &&
    a.column === b.column &&
    a.diagnostics.length === b.diagnostics.length &&
    a.diagnostics.every((diagnostic, index) => diagnostic.message === b.diagnostics[index]?.message)
  );
}

function frameState(version: Version, mounted: Mounted | undefined, attachFor: (screen: PreparedScreen) => AttachScreen): FrameState {
  if (version.status === "loading") return loadingFrame;
  if (version.status === "failed") return { status: "failed", size: resolveFrameSize(), message: version.message };
  const { screen, rejected } = version;
  const cssSize = mounted?.screen === screen ? mounted.cssSize : {};
  return {
    status: "ready",
    name: screen.name,
    size: resolveFrameSize(screen.size, cssSize),
    messages: rejected ? [...rejected, retainedVersionMessage] : screen.diagnostics.map((diagnostic) => diagnostic.message),
    attach: attachFor(screen),
  };
}

/** Reject invalid updates only when a valid version is already displayed. Initial invalid versions still show diagnostics. */
function acceptVersion(previous: Version, next: PreparedScreen): Version {
  const keepPrevious =
    previous.status === "ready" && next.diagnostics.length > 0 && previous.screen.diagnostics.length === 0;
  if (keepPrevious) return { ...previous, rejected: next.diagnostics.map((diagnostic) => diagnostic.message) };
  return { status: "ready", screen: next };
}

function acceptFailure(previous: Version, message: string): Version {
  if (previous.status === "ready") return { ...previous, rejected: [message] };
  return { status: "failed", message };
}
