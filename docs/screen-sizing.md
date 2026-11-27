# Screen names, metadata, and sizes

Status: finalized for ticket 02. Version 1 of the screen sizing contract. The viewer implements these rules, and the Playwright suite verifies them. The CLI validator reuses the same title and metadata rules. [validation.md](validation.md) describes its diagnostics and its static CSS size checks.

The rules for titles and metadata are in `src/design/screenMetadata.ts`. That module has no DOM or Node.js dependencies. The viewer reads the CSS size in `src/viewer/rendering/authoredCssSize.ts`.

## Screen name

1. Use the text of the first `<title>` element. Strip leading and trailing ASCII whitespace, and collapse internal runs of ASCII whitespace to one space (as `document.title` does).
2. If that text is empty, use the filename. Remove the `.html` extension, change each `-` and `_` to a space, and make the first letter upper case. For example, `choose-a_space.html` becomes `Choose a space`. The approved prototype uses the same rule.

## Dimension metadata

```html
<meta name="access-design-width" content="390">
<meta name="access-design-height" content="844">
```

- The names are ASCII case-insensitive. Leading and trailing whitespace in the name is ignored.
- Every `<meta>` element with a matching `name` counts, wherever it is in the document. Put the tags in `<head>`.
- A value is a positive, finite decimal number of CSS pixels, without units. Fractions are allowed. Leading and trailing ASCII whitespace is ignored. The grammar is `digits [ "." digits ]` or `"." digits`.
- These values are invalid: empty, a missing `content` attribute, `0`, `0.0`, a sign (`-390`, `+390`), a trailing point (`390.`), an exponent (`1e3`), `Infinity`, `NaN`, units (`390px`), expressions (`calc(390px)`), and more than one number.
- More than one tag for the same axis is a duplicate error, even when the values agree. No tag for that axis is used.
- A missing tag is valid. That axis falls through to CSS and then to the fallback.

### Diagnostics

`readScreenMetadata(head, fileName)` returns one diagnostic for each axis that has a problem:

```ts
interface ScreenMetadataDiagnostic {
  code: "invalid-dimension-metadata" | "duplicate-dimension-metadata";
  axis: "width" | "height";
  metadataName: string;          // "access-design-width" or "access-design-height"
  values: (string | null)[];     // content of the offending tags; null = no content attribute
  message: string;               // complete sentence, without the file path
}
```

Example messages:

- `access-design-width has the value "390px". Use a positive number of CSS pixels without units, such as "1920".`
- `access-design-width has no content attribute. Use a positive number of CSS pixels without units, such as "1920".`
- `access-design-height is declared 2 times. Keep exactly one access-design-height tag.`

The viewer shows the messages in a list named "Screen diagnostics", between the screen label and the frame.

## Size resolution

Resolve width and height independently. For each axis, use the first source that gives a value:

1. Valid explicit metadata for that axis.
2. The authored CSS size of the screen root for that axis (see below).
3. The fallback: width 1920, height 1080 CSS pixels.

Invalid or duplicate metadata gives no value for that axis, so CSS or the fallback applies. One axis can come from metadata, the other from CSS or the fallback.

## Authored CSS size

### CSS root

For each axis, check `<html>` first, then `<body>`. The first one whose computed `width` (or `height`) is a positive pixel length gives that axis. Selectors such as `html`, `:root`, and `body`, and inline `style` attributes on `<html>` and `<body>`, all count.

### What counts as an authored size

Only a definite length counts. The viewer reads the computed value with CSS Typed OM (`computedStyleMap()`), not the laid-out box.

- Counts: absolute lengths (`390px`), font-relative lengths (`50rem`, `20em`), and `calc()` that resolves to a length (`calc(700px + 0.5px)`). Fractions are kept.
- Does not count: `auto`, `min-content`, `max-content`, `fit-content`, percentages, `calc()` that contains a percentage, and zero.
- `min-width`, `max-width`, `min-height`, and `max-height` are not sources. They still apply to the root's own box inside the frame.

### Intrinsic size

The content's natural size is never a source. A screen with no metadata and no authored CSS size gets the fallback size, even if its content is larger or smaller. Content that is taller or wider than the frame is clipped.

### Box sizing and margins

The frame takes the `width` or `height` value exactly as authored. `box-sizing` does not change the frame. Padding and border of a `content-box` root add to the root's box, not to the frame. Margins move the root inside the frame and do not enlarge it.

This is the same result as opening the file in a browser window of that size. For example, `body { width: 390px; }` with the default 8px body margin gives a 390px frame. The body starts 8px from the left edge, and its last 8px are clipped. Use `margin: 0` on the body to avoid this.

The root stand-in starts a block formatting context (`display: flow-root` in the lowest cascade layer), like a real root element. Body margins therefore stay inside the root and do not move the root box. An author `html { display: block }` would remove this.

### Overflow

- The frame clips everything outside its bounds. It does not scroll, scale, or stretch content.
- `overflow` on `<html>` or `<body>` is not propagated to the frame, as it would be to a browser viewport. It applies to that element's own box, so a root with `overflow: hidden` clips its own content inside the frame. This follows from the stand-in elements and is not separately tested.

### Frame bounds and content

The frame is the outer screen box. CSS controls the content inside it. The viewer does not stretch content to fill the frame and does not grow the frame to fit content. A 300px body in a 390px frame stays 300px wide.

The frame is not a browser viewport. `vw`, `vh`, viewport media queries, and container queries without a declared container use the viewer window (see [rendering.md](rendering.md)). A root size in viewport units therefore resolves against the viewer window when the screen loads. Use fixed CSS lengths or metadata for screen sizes.

### Timing and zoom

The viewer reads the CSS size once, when the screen mounts and its styles apply, before the first paint. Because only computed definite lengths count, the result does not depend on content, fonts, images, the frame size, device pixel ratio, or canvas transforms. Late-loading resources cannot change the frame size.

Chromium lays out boxes in 1/64 px units. Values such as `390.5` and `843.25` are exact. Other fractions are rounded to the nearest 1/64 px.

Browsers without `computedStyleMap()` get no CSS size. Metadata and the fallback still apply. Only Chromium is tested.

## Live updates

The local process watches the design folder and sends a revision on `GET /api/events` (server-sent events). The viewer then reloads each shown screen and its styles.

- A new version with valid metadata replaces the shown version. Its size resolves again.
- A new version with metadata diagnostics does not replace a shown version that has no diagnostics. The viewer keeps the last valid view and size. It shows the new diagnostics and the message "Showing the last valid version of this screen."
- On first load, or when the shown version also has diagnostics, a version with diagnostics is shown. The affected axes use CSS or the fallback.
- A failed reload, such as a file that is missing during a save, keeps the shown version and shows the error.

This is a minimal change signal. Live discovery of added, moved, and removed screens, burst coalescing beyond a 50 ms settle time, and view preservation belong to ticket 05.

## Verified behaviour

`tests/screenSizes.spec.ts` drives the built CLI and viewer and verifies these results:

- Title, filename, and blank-title naming.
- The fallback for a screen with no metadata or CSS size, with content larger than the fallback.
- CSS sizes on the body, on `:root`/`html` (which wins over the body), in `rem`, and in inline styles.
- Mixed sources: metadata width with CSS height, CSS width with fallback height, and fallback width with metadata height.
- Intrinsic keywords, percentages, `calc()` with percentages, and zero are ignored.
- Fractional metadata and CSS values.
- Case-insensitive names and whitespace around values.
- Diagnostics and initial-load fallback for invalid and duplicate metadata, and for each invalid value listed above.
- The same sizes at device pixel ratio 1.5 with a scaled canvas ancestor.
- No stretching of a small body. Padding and default margin offset content without growing the frame. Content beyond the frame is clipped for hit testing.
- Root and body margin positions match the same file opened alone at the frame size.
- An invalid metadata update keeps the last valid view and size. A corrected update replaces it. A CSS size change applies without a reload.
- A screen file that is missing during an update keeps the shown view and shows the load error.
