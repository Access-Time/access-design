import { resolveDesignPath } from "./designPaths.js";
import { screensFolder } from "./pages.js";

/** Marks an element in a screen as a screen link. The value is a path to another screen file. */
export const screenLinkAttribute = "data-access-design-link";

/**
 * Why a screen link cannot be followed.
 *
 * - `empty`: the value has no text.
 * - `external`: the value has a URL scheme, starts with `//`, or is an absolute path.
 * - `not-a-screen`: the value resolves outside the screens folder or to a file that is not HTML.
 * - `missing`: the value resolves to a screen path that is not known, or names no file: its
 *   percent-encoding is invalid, or a name holds an encoded separator such as `%2F`.
 */
export type ScreenLinkUnavailableReason = "empty" | "external" | "not-a-screen" | "missing";

export type ScreenLinkResolution =
  | { kind: "screen"; path: string }
  | { kind: "unavailable"; reason: ScreenLinkUnavailableReason };

/**
 * Resolves a screen link value with the design-path rule of other local
 * references, then applies the screen rules. Both `validate` and Studio use
 * this function, so they always agree.
 *
 * @param sourcePath The design-folder path of the screen that holds the link, such as `screens/booking/start.html`.
 * @param value The raw attribute value.
 * @param screenPaths The design-folder paths of the known screens.
 */
export function resolveScreenLink(sourcePath: string, value: string, screenPaths: ReadonlySet<string>): ScreenLinkResolution {
  const target = resolveDesignPath(sourcePath, value);
  switch (target.kind) {
    case "empty":
      return unavailable("empty");
    case "external":
    case "absolute-path":
      return unavailable("external");
    case "outside":
      return unavailable("not-a-screen");
    case "invalid":
      return unavailable("missing");
    case "fragment":
      return screenResult(sourcePath, screenPaths);
    case "path":
      return screenResult(target.path, screenPaths);
  }
}

function screenResult(path: string, screenPaths: ReadonlySet<string>): ScreenLinkResolution {
  if (!path.startsWith(`${screensFolder}/`) || !path.toLowerCase().endsWith(".html")) return unavailable("not-a-screen");
  return screenPaths.has(path) ? { kind: "screen", path } : unavailable("missing");
}

function unavailable(reason: ScreenLinkUnavailableReason): ScreenLinkResolution {
  return { kind: "unavailable", reason };
}
