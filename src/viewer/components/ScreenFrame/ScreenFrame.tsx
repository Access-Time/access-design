import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { resolveScreenSize, type ResolvedScreenSize } from "../../../design/screenMetadata";
import { designResourcePrefix } from "../../../design/snapshot";
import { prepareScreen, type PreparedScreen } from "../../rendering";

interface ScreenFrameProps {
  /** Normalized screen path relative to the design folder. */
  path: string;
}

type FrameState =
  | { status: "loading" }
  | { status: "ready"; screen: PreparedScreen }
  | { status: "failed"; message: string };

/** Shows one screen at its resolved size, labelled with its name. */
export function ScreenFrame({ path }: ScreenFrameProps) {
  const [state, setState] = useState<FrameState>({ status: "loading" });
  const [size, setSize] = useState<ResolvedScreenSize>();
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let current = true;
    const sourceUrl = new URL(designResourcePrefix + encodePath(path), window.location.href);
    prepareScreen(sourceUrl, path).then(
      (screen) => current && setState({ status: "ready", screen }),
      (error: unknown) =>
        current && setState({ status: "failed", message: error instanceof Error ? error.message : String(error) }),
    );
    return () => {
      current = false;
    };
  }, [path]);

  // Mount before paint, so the frame never shows at a provisional size.
  useLayoutEffect(() => {
    if (state.status !== "ready" || !hostRef.current) return;
    const mounted = state.screen.mount(hostRef.current);
    setSize(resolveScreenSize(state.screen.size, mounted.cssSize));
    return mounted.remove;
  }, [state]);

  if (state.status === "failed") {
    return (
      <figure className="screen-frame">
        <figcaption className="screen-label">{path}</figcaption>
        <p className="screen-error" role="alert">
          {state.message}
        </p>
      </figure>
    );
  }
  if (state.status === "loading") {
    return (
      <figure className="screen-frame" aria-busy="true">
        <figcaption className="screen-label">{path}</figcaption>
      </figure>
    );
  }
  // Until the CSS size is read, metadata and the fallback give a provisional size.
  const frame = size ?? resolveScreenSize(state.screen.size, {});
  return (
    <figure className="screen-frame">
      <figcaption className="screen-label">{state.screen.name}</figcaption>
      {state.screen.diagnostics.length > 0 && (
        <ul className="screen-diagnostics" aria-label="Screen diagnostics">
          {state.screen.diagnostics.map((diagnostic) => (
            <li key={diagnostic.axis}>{diagnostic.message}</li>
          ))}
        </ul>
      )}
      <div className="screen-host" ref={hostRef} style={{ width: frame.width, height: frame.height }} />
    </figure>
  );
}

function encodePath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}
