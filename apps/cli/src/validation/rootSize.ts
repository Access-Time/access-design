import { dimensionMetadataNames } from "@access-design/shared/screenMetadata";
import type { RootSizeDeclaration } from "./cssFacts.js";

export interface RootSizeProblem {
  severity: "error" | "warning";
  code: "invalid-css-size" | "viewport-relative-css-size";
  message: string;
}

/** CSS length units from CSS Values 4, including viewport and container units. */
const lengthUnits = new Set(
  [
    "px", "cm", "mm", "q", "in", "pt", "pc",
    "em", "rem", "ex", "rex", "cap", "rcap", "ch", "rch", "ic", "ric", "lh", "rlh",
    ...["", "s", "l", "d"].flatMap((prefix) => ["vw", "vh", "vi", "vb", "vmin", "vmax"].map((unit) => prefix + unit)),
    "cqw", "cqh", "cqi", "cqb", "cqmin", "cqmax",
  ],
);

/** Keywords that `width` and `height` accept, including CSS-wide keywords. */
const sizeKeywords = new Set([
  "auto", "min-content", "max-content", "fit-content", "stretch", "contain",
  "inherit", "initial", "unset", "revert", "revert-layer",
]);

const number = String.raw`[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?`;
const dimensionPattern = new RegExp(`^(${number})([a-z]*|%)$`, "i");
const viewportUnitPattern = new RegExp(`(?:^|[^a-z0-9_-])${number}(?:[sld]?v(?:w|h|i|b|min|max)|cq(?:w|h|i|b|min|max))(?![a-z0-9_-])`, "i");

/**
 * Checks one `width` or `height` declaration on the screen root.
 *
 * Only definite problems are errors: a value that is not valid CSS for the
 * property. Values with functions, such as `calc()` or `var()`, are never
 * errors, because they can be valid in ways static checks cannot evaluate.
 * Valid values that do not give a size (`auto`, `%`, `0`) are not problems:
 * the screen falls back to metadata or the default size, as documented.
 */
export function checkRootSize(declaration: RootSizeDeclaration): RootSizeProblem | undefined {
  const value = declaration.value
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/!\s*important\s*$/i, "")
    .trim();
  const subject = `The screen root ${declaration.property} ${JSON.stringify(value)}`;

  if (viewportUnitPattern.test(value)) {
    return {
      severity: "warning",
      code: "viewport-relative-css-size",
      message:
        `${subject} uses viewport or container units. In Studio they resolve against the Studio window, not the screen. ` +
        `Use a fixed length or ${dimensionMetadataNames[declaration.property]} metadata, and check the screen in Studio.`,
    };
  }

  const reason = invalidReason(value);
  if (reason === undefined) return undefined;
  return {
    severity: "error",
    code: "invalid-css-size",
    message: `${subject} is not valid CSS, so the browser ignores it. ${reason}`,
  };
}

/** Returns why a value is definitely invalid for `width` or `height`, or `undefined` when it is valid or not checkable. */
function invalidReason(value: string): string | undefined {
  if (value === "" || value.includes("(")) return undefined;
  const tokens = value.split(/\s+/);
  if (tokens.length > 1) return `A size takes one value; write the number and unit together, such as "390px".`;

  const dimension = dimensionPattern.exec(value);
  if (dimension) {
    const [, amount = "", unit = ""] = dimension;
    const quantity = Number(amount);
    if (unit === "") return quantity === 0 ? undefined : `A nonzero length needs a unit, such as "${amount}px".`;
    if (unit !== "%" && !lengthUnits.has(unit.toLowerCase())) return `"${unit}" is not a CSS length unit.`;
    return quantity < 0 ? "A size cannot be negative." : undefined;
  }

  if (/^-?[a-z_][a-z0-9_-]*$/i.test(value)) {
    // Vendor-prefixed keywords, such as -webkit-fill-available, are not judged.
    if (value.startsWith("-") || sizeKeywords.has(value.toLowerCase())) return undefined;
    return `"${value}" is not a size keyword. Use a length, such as "390px".`;
  }
  return undefined;
}
