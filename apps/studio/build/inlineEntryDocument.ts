/**
 * Makes one HTML document that holds the Studio script and stylesheet, so a
 * static entry document needs no other Studio files. `files` maps bundle file
 * names, such as `assets/index-1.js`, to their text. `notices` are the
 * third-party license notices, kept in a comment at the start of the script.
 */
export function inlineEntryDocument(html: string, files: ReadonlyMap<string, string>, notices: string): string {
  if (notices.includes("*/")) throw new Error("The license notices contain */, which would end their comment early.");
  const read = (reference: string): string => {
    const name = reference.replace(/^\.\//, "");
    const text = files.get(name);
    if (text === undefined) throw new Error(`The Studio bundle has no ${name} for the static entry document.`);
    return text;
  };

  const inlined = html
    .replace(/<script type="module" crossorigin src="([^"]+)"><\/script>/g, (_tag, src: string) => {
      const script = read(src);
      if (/<\/script|<!--/i.test(script)) throw new Error(`${src.replace(/^\.\//, "")} contains text that would end an inline script.`);
      return `<script type="module">/*! ${notices} */\n${script}</script>`;
    })
    .replace(/<link rel="stylesheet" crossorigin href="([^"]+)">/g, (_tag, href: string) => {
      const style = read(href);
      if (/<\/style/i.test(style)) throw new Error(`${href.replace(/^\.\//, "")} contains text that would end an inline style.`);
      return `<style>${style}</style>`;
    });

  const remaining = /(?:src|href)="(\.\/[^"]*)"/.exec(inlined);
  if (remaining) throw new Error(`The static entry document cannot reference ${remaining[1]}.`);
  return inlined;
}
