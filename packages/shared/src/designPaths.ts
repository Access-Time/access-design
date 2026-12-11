/**
 * The one rule for which design-folder file a reference names. Screen links,
 * `validate`, `export`, the local server, and Studio all use it, so they agree
 * on which references are local and which file a local reference names.
 */

// The WHATWG URL parser exists in Node and in browsers. Shared code has no DOM
// or Node types, so declare only the part that this module uses.
declare const URL: new (url: string, base: string) => { readonly pathname: string };

/**
 * Why a reference cannot name a design-folder file, although it is inside the folder.
 *
 * - `percent-encoding`: a `%` is not followed by valid UTF-8 percent-encoding, as in `%ZZ` or `caf%E9`.
 * - `encoded-separator`: a segment decodes to a name with `/`, as in `mobile%2Fstart.html`.
 *   An encoded `/` stays part of one name, as in a browser, and no file name can hold `/`.
 *   An encoded `\` (`%5C`) is different: it names a `\` character, which a file name can hold on POSIX.
 */
export type InvalidDesignPathReason = "percent-encoding" | "encoded-separator";

/** A design-folder path, or why an encoded path does not name one. */
export type DecodedDesignPath = { kind: "path"; path: string } | { kind: "invalid"; reason: InvalidDesignPathReason };

/**
 * What a reference names, relative to a file in the design folder.
 *
 * - `path`: a path relative to the design folder, with `/` between decoded names.
 *   It ends with `/` when it names a folder, and it is `""` for the design folder itself.
 *   A reference with only a query, such as `?v=2`, names the file that holds it.
 * - `empty`: the reference has no text.
 * - `fragment`: the reference has only a fragment, such as `#top`. It names a part of the file that holds it.
 * - `external`: the reference has a URL scheme, such as `https:` or `data:`, or a host, such as `//cdn`.
 * - `absolute-path`: the reference starts with one `/` or `\`. It names a path from the server root,
 *   which is not the design folder when the folder is hosted below a path.
 * - `outside`: the dot segments of the reference climb out of the design folder.
 * - `invalid`: the reference is inside the design folder but names no file. See {@link InvalidDesignPathReason}.
 */
export type DesignPathResolution =
  | DecodedDesignPath
  | { kind: "empty" | "fragment" | "external" | "absolute-path" | "outside" };

/**
 * What kind of reference a value is, before it is resolved.
 *
 * - `relative`: a path relative to the file that holds it, such as `../shared/theme.css`.
 * - The other kinds are as in {@link DesignPathResolution}.
 */
export type ReferenceKind = "empty" | "fragment" | "external" | "absolute-path" | "relative";

/**
 * Classifies a reference the way the URL parser reads it. Like the URL parser,
 * it ignores surrounding whitespace and control characters, and tabs and newlines inside the value.
 *
 * @returns The kind and the value that the URL parser reads.
 */
export function classifyReference(reference: string): { kind: ReferenceKind; value: string } {
  const value = reference.replace(/^[\u0000- ]+|[\u0000- ]+$/g, "").replace(/[\t\n\r]/g, "");
  if (value === "") return { kind: "empty", value };
  if (value.startsWith("#")) return { kind: "fragment", value };
  if (/^[a-z][a-z0-9+.-]*:/i.test(value) || /^[/\\]{2}/.test(value)) return { kind: "external", value };
  if (/^[/\\]/.test(value)) return { kind: "absolute-path", value };
  return { kind: "relative", value };
}

const placeholderOrigin = "http://access-design.invalid";
/**
 * Two placeholder folders: a reference that climbs out of one folder and
 * comes back by name cannot come back into both. Nothing is fetched.
 */
const placeholderFolders = ["/a/", "/b/"] as const;

/**
 * Resolves a reference the way a browser resolves it in a file of the design folder.
 *
 * Like the URL parser, it ignores surrounding whitespace and control
 * characters and tabs and newlines inside the value, treats `\` as `/`, and
 * applies `.`, `..`, `%2e`, and `%2E` dot segments. It removes the query and
 * the fragment. It decodes each name separately with {@link decodeDesignPath}.
 *
 * @param fromPath The design-folder path of the file that holds the reference, such as `screens/booking/start.html`.
 * @param reference The raw reference, such as an attribute value.
 */
export function resolveDesignPath(fromPath: string, reference: string): DesignPathResolution {
  const { kind, value } = classifyReference(reference);
  if (kind !== "relative") return { kind };

  const encodedFrom = fromPath.split("/").map(encodeURIComponent).join("/");
  const [first, second] = placeholderFolders.map((folder) => {
    const { pathname } = new URL(value, `${placeholderOrigin}${folder}${encodedFrom}`);
    return pathname.startsWith(folder) ? pathname.slice(folder.length) : undefined;
  });
  if (first === undefined || first !== second) return { kind: "outside" };
  return decodeDesignPath(first);
}

/**
 * Decodes the part of a parsed URL path below the design folder, such as
 * `screens/caf%C3%A9.html`, into a design-folder path. It decodes each name
 * separately, so `%2F` and `%5C` never split a name into folders. A decoded
 * `/` makes the path invalid. A decoded `\` stays a character of the name.
 *
 * @param encodedPath A URL path below the design folder, without a leading `/`, with dot segments already resolved.
 */
export function decodeDesignPath(encodedPath: string): DecodedDesignPath {
  const names: string[] = [];
  for (const segment of encodedPath.split("/")) {
    let name: string;
    try {
      name = decodeURIComponent(segment);
    } catch {
      return { kind: "invalid", reason: "percent-encoding" };
    }
    if (name.includes("/")) return { kind: "invalid", reason: "encoded-separator" };
    names.push(name);
  }
  return { kind: "path", path: names.join("/") };
}
