import { screenAxes, type PartialScreenSize } from "@access-design/shared/screenMetadata";

/**
 * Reads the authored CSS screen size from a mounted screen.
 *
 * For each axis, the first of `ad-html` (the source root) and `ad-body` whose
 * computed `width` or `height` is a positive pixel length gives the size. The
 * computed value is used, not the laid-out box, so the result does not depend on
 * content, fonts, images, the frame size, box sizing, or canvas transforms.
 * `auto`, intrinsic keywords, percentages, and `calc()` with percentages are not
 * authored sizes. They depend on the frame or on content, so they fall through
 * to the next source.
 *
 * Requires CSS Typed OM (`computedStyleMap`). Without it, no CSS size is read.
 */
export function readAuthoredCssSize(screen: HTMLElement): PartialScreenSize {
  const html = screen.querySelector(":scope > ad-html");
  const body = html?.querySelector(":scope > ad-body");
  const roots = [html, body].filter((element): element is Element => element != null);
  const size: PartialScreenSize = {};
  for (const axis of screenAxes) {
    for (const root of roots) {
      const pixels = definitePixels(root, axis);
      if (pixels !== undefined) {
        size[axis] = pixels;
        break;
      }
    }
  }
  return size;
}

function definitePixels(element: Element, property: string): number | undefined {
  if (typeof element.computedStyleMap !== "function") return undefined;
  const value = element.computedStyleMap().get(property);
  if (!(value instanceof CSSUnitValue) || value.unit !== "px") return undefined;
  return Number.isFinite(value.value) && value.value > 0 ? value.value : undefined;
}
