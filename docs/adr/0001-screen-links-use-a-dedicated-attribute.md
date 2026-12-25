# Screen links use a dedicated attribute

An author marks a screen link with a `data-access-design-link` attribute on any element, and its value names the target screen relative to the screen file. Studio ignores `href` for navigation, so an ordinary `<a href>` stays inert.

We chose this over plain `<a href>` links because designs often use buttons, cards, and list rows as tap targets, and because the author should decide which elements are flow steps. Making every relative `<a href>` clickable would make links that the author never meant as flow steps clickable in existing designs. We rejected a custom element such as `<ad-link>` because it would force authors to wrap existing markup in an element that has no default styling or meaning.

Studio also replaces the target of each `<a>` and `<area>` link in a rendered screen with a fragment of the same document. A host page can stop a click on a link before Studio receives it: a Notion HTML block stops each click on a link to another URL and asks to open that URL, so a screen link on an `<a href>` never followed. The element stays a link, so its role, its link styles, and selectors such as `a[href]` still apply.
