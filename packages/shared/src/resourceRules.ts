/**
 * The resource rules that Studio applies when it renders a screen and that
 * `validate` applies when it checks one. Both read the same screen elements,
 * so they must agree on which attributes load files.
 */

/**
 * What Studio does with one attribute of a rendered screen element. `validate`
 * checks the local files of `load` and `srcset` attributes.
 *
 * - `remove`: event handlers, `srcdoc`, `autofocus`, and `javascript:` URLs.
 * - `load`: a URL that the browser loads. Resolve it, track it, and version it.
 * - `navigate`: a URL that the browser only opens on navigation. Resolve it only.
 * - `srcset` and `style`: resolve each URL inside the value, and track it.
 * - `keep`: leave the attribute unchanged.
 */
export type AttributeAction = "remove" | "load" | "navigate" | "srcset" | "style" | "keep";

const urlAttributes = ["src", "href", "xlink:href", "poster", "action", "formaction", "background", "cite", "longdesc"];
const navigationAttributes = ["action", "formaction", "cite", "longdesc"];
const srcsetAttributes = ["srcset", "imagesrcset"];

/**
 * Applies one rule to every element, so an element that Studio keeps never
 * loads a file that `validate` does not check. Elements that Studio removes,
 * such as `script` and `iframe`, never reach this rule.
 *
 * @param elementName The local name of the element, such as `img` or `feImage`.
 * @param attributeName The qualified attribute name, such as `src` or `xlink:href`.
 */
export function attributeAction(elementName: string, attributeName: string, value: string): AttributeAction {
  const name = attributeName.toLowerCase();
  if (name.startsWith("on") || name === "srcdoc" || name === "autofocus") return "remove";
  if (urlAttributes.includes(name)) {
    if (/^\s*javascript:/i.test(value)) return "remove";
    return loadsResource(elementName.toLowerCase(), name) ? "load" : "navigate";
  }
  if (srcsetAttributes.includes(name)) return "srcset";
  if (name === "style") return "style";
  return "keep";
}

function loadsResource(elementName: string, attributeName: string): boolean {
  if (navigationAttributes.includes(attributeName)) return false;
  const isLink = elementName === "a" || elementName === "area";
  return !(isLink && (attributeName === "href" || attributeName === "xlink:href"));
}

export interface LinkAttributes {
  rel: string | undefined;
  href: string | undefined;
  /** True when the element has a `disabled` attribute. */
  disabled: boolean;
}

/** A `<link>` loads a stylesheet when `rel` has `stylesheet` but not `alternate`. Link types ignore letter case. */
export function isStylesheetLink({ rel, href, disabled }: LinkAttributes): boolean {
  const types = (rel ?? "").toLowerCase().split(/[\t\n\f\r ]+/);
  if (!types.includes("stylesheet") || types.includes("alternate") || disabled) return false;
  return href !== undefined && trimAsciiWhitespace(href) !== "";
}

/**
 * A local reference has no scheme and no host, so it names a path on the
 * server of the file that contains it. For a design file, that server is
 * Studio. Empty references and fragments (`#id`) name the document itself.
 * Like the URL parser, this ignores tabs and newlines inside the value.
 */
export function isLocalReference(value: string): boolean {
  const reference = trimAsciiWhitespace(value).replace(/[\t\n\r]/g, "");
  if (reference === "" || reference.startsWith("#")) return false;
  return !/^[a-z][a-z0-9+.-]*:/i.test(reference) && !/^[/\\]{2}/.test(reference);
}

function trimAsciiWhitespace(value: string): string {
  return value.replace(/^[\t\n\f\r ]+|[\t\n\f\r ]+$/g, "");
}
