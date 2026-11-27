# Design folder validation

Status: version 1 of the validation contract (ticket 06). `tests/validate.spec.ts` verifies it through the built CLI.

Validation is a static check of the files in a design folder. It finds authoring errors before visual review. It does not render screens, so it cannot confirm layout, typography, or that fonts and images look correct. Always inspect the screens in the viewer after validation passes.

## Command

```sh
access-design validate [design-folder]
```

- The design folder defaults to `./.design`.
- `--help` (or `-h`) prints the usage.
- The command only reads files. It never creates, changes, or deletes a file or folder.
- Validation needs no workspace file. A `workspace.json` is ignored.

## Exit codes

| Code | Meaning |
| --- | --- |
| `0` | No errors. Warnings can be present. |
| `1` | One or more errors. |
| `2` | Usage error: an unknown option, more than one folder, or a design folder path that does not exist or is not a folder. Nothing is checked. The message goes to standard error and starts with `access-design:`. |

## Output format

The report goes to standard output. Each diagnostic is one line:

```text
<path>[:<line>:<column>]: <severity> <code>: <message>
```

- `<path>` is relative to the design folder and uses forward slashes, for example `screens/booking/mobile.html` or `shared/theme.css`. It is the file that contains the problem. For a reference, this is the file that contains the reference, not its target.
- `<line>` and `<column>` are 1-based. They point at the attribute, `<meta>` tag, CSS `url()`/`@import` value, or CSS declaration. For a `style` attribute, they point at the attribute. Folder-level and file-level problems have no position.
- `<severity>` is `error` or `warning`.
- `<message>` is one or more complete sentences. A reference message quotes the URL as written and gives the resolved path relative to the design folder.

Diagnostics are sorted by path, then line, then column. Two summary lines follow them:

```text
Checked 4 screens and 2 stylesheets in .design: 1 error, 1 warning.
Paths are relative to the design folder. These checks do not cover rendering: review the screens in the viewer.
```

The folder in the summary is relative to the current working directory.

Example:

```text
screens/booking/mobile.html:5:3: error invalid-dimension-metadata: access-design-width has the value "390px". Use a positive number of CSS pixels without units, such as "1920".
screens/booking/mobile.html:11:8: error missing-resource: The <img src> reference "../../assets/lost.png" resolves to assets/lost.png, which does not exist.
shared/theme.css:4:8: warning viewport-relative-css-size: The screen root height "100vh" uses viewport or container units. In the viewer they resolve against the viewer window, not the screen. Use a fixed length or access-design-height metadata, and check the screen in the viewer.
```

## Errors

Errors make validation fail (exit code `1`).

| Code | Cause |
| --- | --- |
| `missing-screens-folder` | The design folder has no `screens` folder, or `screens` is a file. An empty `screens` folder is valid. |
| `unreadable-path` | A screen, stylesheet, or discovery folder cannot be read, for example because of file permissions. The message gives the system error code, such as `EACCES`. |
| `invalid-dimension-metadata` | One `access-design-width` or `access-design-height` tag has a value that is not a positive decimal number of CSS pixels. The position is the tag. |
| `duplicate-dimension-metadata` | A screen has more than one tag for the same dimension, even when the values agree. The position is the first tag. |
| `invalid-css-size` | A `width` or `height` declaration on the screen root is definitely not valid CSS. The browser ignores it. See [CSS size checks](#css-size-checks). |
| `missing-resource` | A local reference resolves to a path that does not exist, to a folder, to a broken symbolic link, or to an invalid percent-encoded path. |
| `resource-case-mismatch` | A local reference matches a file only when letter case is ignored. It works on a case-insensitive file system, such as the macOS default, but breaks on a case-sensitive one. |
| `reference-outside-design-folder` | A reference starts with `/`, goes above the design folder with `../`, or reaches a symbolic link whose target is outside the design folder. The viewer serves only files inside the design folder. |

The two metadata codes and their messages come from the shared rules in `src/design/screenMetadata.ts`. The viewer uses the same rules (see [screen-sizing.md](screen-sizing.md)). Missing metadata is valid.

## Warnings

Warnings do not change the exit code. They identify valid source whose result depends on rendering, so a static check cannot decide it. Check these screens in the viewer.

| Code | Cause |
| --- | --- |
| `viewport-relative-css-size` | A screen root `width` or `height` uses viewport or container units (`vw`, `vh`, `vi`, `vb`, `vmin`, `vmax`, their `s`, `l`, and `d` forms, or `cq*` units), also inside functions such as `calc()`. In the viewer these resolve against the viewer window, not the screen frame. |
| `quirks-mode` | The screen has no `<!doctype html>`. Opened on its own, it renders in quirks mode. The viewer always renders it in standards mode, so the two can differ. |

## Discovery

Validation uses the viewer's discovery (`readWorkspace` in `src/workspace/`). Every `.html` file below `screens/` (any letter case) is a screen. Empty page folders are valid. Files outside `screens/` are not screens and are not checked unless a screen references them.

## HTML parsing and metadata

Validation parses each screen with [parse5](https://github.com/inikulin/parse5), a parser that follows the HTML Standard. Scripting is disabled, as it is for the viewer's `DOMParser`. Therefore `<noscript>` content is parsed as elements.

- Title: the text of the first HTML `<title>` element. Template content is not searched.
- Metadata: every HTML `<meta>` element with a `name` attribute, in document order, wherever it is in the document.

## Static reference coverage

Validation checks exactly the references that the viewer loads. A reference is checked when it is local. These references are not local and are not checked:

- Empty values and fragments (`#id`).
- URLs with a scheme, such as `https:`, `http:`, `data:`, `blob:`, or `mailto:`.
- Protocol-relative URLs (`//cdn.example.com/x.png`).

A local reference resolves the way the viewer loads it: as a URL, relative to the file that contains it, below the server's `/design/` route. The query (`?v=2`) and fragment (`#icon`) are removed. Percent-encoding is decoded (`my%20logo.svg` finds `my logo.svg`). The target must be a file inside the design folder, with the same letter case on every path segment.

### HTML

| Source | Checked |
| --- | --- |
| `<link rel="stylesheet" href>` | Yes, unless `rel` also has `alternate`, the link has `disabled`, or `href` is empty. Links inside `<noscript>` count, as in the viewer. The stylesheet is then checked too. |
| `<img src>`, `<img srcset>` | Yes. Each `srcset` candidate is checked. |
| `<source src>`, `<source srcset>` | Yes. |
| `<video src>`, `<video poster>`, `<audio src>`, `<track src>` | Yes. |
| `<input type="image" src>` | Yes. |
| SVG `<image>`, `<use>`, `<feImage>` with `href` or `xlink:href` | Yes. A fragment-only `<use href="#id">` is not a file reference. |
| `style` attribute `url()` | Yes, on every rendered element, including `<html>` and `<body>`. |
| `<style>` element | Yes. Its `url()` values and `@import` rules are checked as CSS. |
| Elements the viewer removes: `script`, `noscript`, `iframe`, `frame`, `frameset`, `object`, `embed`, `portal`, `base`, `meta`, `link`, `style` | Their attributes and content are not checked, except stylesheet links and `<style>` text as stated above. |
| `<template>` content | No. It does not render. |
| `<a href>`, `<area href>`, `<form action>`, `formaction`, `cite`, `longdesc` | No. They are navigation targets or metadata. The viewer does not load them. |
| Other `<link>` types (`icon`, `preload`, `manifest`) and `<meta>` content | No. The viewer removes them. |
| `<base href>` | Ignored. The viewer resolves references against the file itself. |

### CSS

CSS is parsed with [css-tree](https://github.com/csstree/csstree). It recovers from syntax errors as browsers do. Unparsable parts are skipped, not reported.

| Source | Checked |
| --- | --- |
| `@import url(...)` and `@import "..."` | Yes, relative to the stylesheet that contains it. The imported stylesheet is then checked too. An `@import` after any rule other than `@charset`, an `@layer` statement, or another `@import` is ignored, as browsers ignore it. |
| `url(...)` in any declaration or at-rule, including `@font-face` `src` and `cursor` | Yes, relative to the stylesheet that contains it. Every `src` candidate is checked, even when another candidate exists. |
| Strings inside `image-set()` and `-webkit-image-set()` | Yes. |
| `@namespace` URLs | No. They name a namespace and load nothing. |
| `local()` font sources | No. They are not files. |

Each stylesheet is checked once per run, even when several screens use it. The summary counts these stylesheets. Circular `@import` chains are followed once. A missing stylesheet is reported where it is referenced and is not counted.

## CSS size checks

These checks apply to `width` and `height` declarations on the screen root:

- Style rules where the subject of a selector (the part after the last combinator) includes `html`, `body`, or `:root`. Examples: `html`, `body.mobile`, `:root`, `html, .card`. Rules inside `@media`, `@supports`, and `@layer` count. `body .card` does not count.
- `style` attributes on `<html>` and `<body>`.

The validator does not know which rules match at render time. It reports a value only when the value is invalid CSS wherever it applies.

### Errors (`invalid-css-size`)

The value has no function (no `(`) and is one of these:

- More than one value, such as `390 px` or `390px 844px`.
- A nonzero number without a unit, such as `390`.
- A number with an unknown unit, such as `390pxx` or `390dp`. Units are matched case-insensitively against the CSS Values 4 length units, the container query units (`cqw`, `cqh`, `cqi`, `cqb`, `cqmin`, `cqmax`), and `%`.
- A negative length or percentage, such as `-844px`.
- An identifier that is not a size keyword. The accepted keywords are `auto`, `min-content`, `max-content`, `fit-content`, `stretch`, `contain`, and the CSS-wide keywords `inherit`, `initial`, `unset`, `revert`, and `revert-layer`. Vendor-prefixed keywords, such as `-webkit-fill-available`, are accepted.

### Not errors

- Values with functions, such as `calc()`, `min()`, `var()`, `env()`, `fit-content()`, `calc-size()`, or `anchor-size()`. Static analysis cannot evaluate them.
- Valid values that do not give a size, such as `auto`, `0`, or `50%`. The axis falls back to metadata or the default size, as [screen-sizing.md](screen-sizing.md) describes.
- `!important` on a valid value.
- `min-width`, `max-width`, `min-height`, `max-height`, `inline-size`, and `block-size`. They are not screen size sources.
- Width and height declarations on other elements.

## What validation does not check

These need visual review in the viewer:

- Layout, overflow, typography, colours, and visual quality.
- Whether a font or image file has valid content, or whether a font `format()` matches the file.
- Remote resources (`https:` and similar).
- The frame size that results from CSS. The viewer reads computed values after styles apply.
- Selector matching. Validation cannot tell whether a root rule applies.
- Collisions of document-wide names (`@font-face` families, `@keyframes`, IDs) between screens. See [rendering.md](rendering.md).
- References built at run time by scripts. Scripts never run in the viewer.
- HTML syntax errors. Browsers recover from them, and so does the parser.
