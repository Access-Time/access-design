import { useEffect, useRef, useState } from "react";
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

  useEffect(() => {
    if (state.status !== "ready" || !hostRef.current) return;
    return state.screen.mount(hostRef.current);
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
  return (
    <figure className="screen-frame">
      <figcaption className="screen-label">{state.screen.name}</figcaption>
      <div className="screen-host" ref={hostRef} style={{ width: state.screen.width, height: state.screen.height }} />
    </figure>
  );
}

function encodePath(path: string): string {
  return path.split("/").map(encodeURIComponent).join("/");
}
