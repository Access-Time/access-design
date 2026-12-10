import { screensFolder } from "./pages.js";

/** Marks an element in a screen as a screen link. The value is a path to another screen file. */
export const screenLinkAttribute = "data-access-design-link";

/**
 * Why a screen link cannot be followed.
 *
 * - `empty`: the value has no text.
 * - `external`: the value has a URL scheme, starts with `//`, or is an absolute path.
 * - `not-a-screen`: the value resolves outside the screens folder or to a file that is not HTML.
 * - `missing`: the value resolves to a screen path that is not known.
 */
export type ScreenLinkUnavailableReason = "empty" | "external" | "not-a-screen" | "missing";

export type ScreenLinkResolution =
  | { kind: "screen"; path: string }
  | { kind: "unavailable"; reason: ScreenLinkUnavailableReason };

/**
 * Resolves a screen link value the way other local references resolve:
 * relative to the folder of the source screen, inside the design folder.
 * Both `validate` and Studio use this function, so they always agree.
 *
 * @param sourcePath The design-folder path of the screen that holds the link, such as `screens/booking/start.html`.
 * @param value The raw attribute value.
 * @param screenPaths The design-folder paths of the known screens.
 */
export function resolveScreenLink(sourcePath: string, value: string, screenPaths: ReadonlySet<string>): ScreenLinkResolution {
  // Like the URL parser, ignore tabs and newlines inside the value and treat backslashes as slashes.
  const reference = value
    .replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, "")
    .replace(/[\t\n\r]/g, "")
    .replace(/\\/g, "/");
  if (reference === "") return unavailable("empty");
  if (/^[a-z][a-z0-9+.-]*:/i.test(reference) || reference.startsWith("/")) return unavailable("external");

  const relativePath = reference.replace(/[?#].*$/s, "");
  // A value with only a query or a fragment names the source screen itself.
  if (relativePath === "") return screenResult(sourcePath, screenPaths);

  const segments = sourcePath.split("/").slice(0, -1);
  const parts = relativePath.split("/");
  for (const [index, part] of parts.entries()) {
    const dotSegment = part.replace(/%2e/gi, ".");
    if (dotSegment === "." || dotSegment === "..") {
      if (dotSegment === ".." && segments.pop() === undefined) return unavailable("not-a-screen");
      if (index === parts.length - 1) segments.push("");
      continue;
    }
    let segment: string;
    try {
      segment = decodeURIComponent(part);
    } catch {
      return unavailable("missing");
    }
    // An encoded separator names a file with that character, as in a browser, and no screen has one.
    if (/[\\/]/.test(segment)) return unavailable("missing");
    segments.push(segment);
  }
  return screenResult(segments.join("/"), screenPaths);
}

function screenResult(path: string, screenPaths: ReadonlySet<string>): ScreenLinkResolution {
  if (!path.startsWith(`${screensFolder}/`) || !path.toLowerCase().endsWith(".html")) return unavailable("not-a-screen");
  return screenPaths.has(path) ? { kind: "screen", path } : unavailable("missing");
}

function unavailable(reason: ScreenLinkUnavailableReason): ScreenLinkResolution {
  return { kind: "unavailable", reason };
}
