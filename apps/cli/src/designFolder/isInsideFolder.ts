import path from "node:path";

/**
 * Whether `candidate` is `folder` itself or a path below it. Both paths must be
 * absolute. The check compares whole path segments, so a name such as
 * `..x.css` is inside, but `..`, `../x`, and a path on another drive are not.
 * Resolve links with `realpath` before the call when links must not escape.
 */
export function isInsideFolder(folder: string, candidate: string): boolean {
  const relative = path.relative(folder, candidate);
  return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}
