import type { EmbeddedFiles } from "@access-design/shared/entryDocument";
import { designPathOf, designResourceUrl, embeddedDesignUrl } from "../../lib/designResourceUrl";
import { installEmbeddedFonts } from "../embeddedFonts";
import type { DesignFiles, ScreenFiles } from "./designFiles";

/**
 * Reads the design files that an exported entry document carries. Files
 * resolve against a fixed base, because the page URL of an export can be
 * `about:srcdoc`. A file that the export does not contain is a problem of the
 * screen that uses it, so the gap shows on its frame and in the console.
 */
export function embeddedDesignFiles(files: EmbeddedFiles): DesignFiles {
  const textOf = (path: string | undefined): string | undefined =>
    path !== undefined && Object.hasOwn(files.text, path) ? files.text[path] : undefined;
  const assetOf = (path: string | undefined): string | undefined =>
    path !== undefined && Object.hasOwn(files.assets, path) ? files.assets[path] : undefined;

  return {
    urlOf: (path) => designResourceUrl(path, embeddedDesignUrl),
    installFonts: installEmbeddedFonts,
    readScreen(screenPath): ScreenFiles {
      const problems = new Set<string>();
      const missing = (url: URL, path: string | undefined): void => {
        const name = path ?? (url.origin === embeddedDesignUrl.origin ? url.pathname : url.href);
        const problem = `The export does not contain ${name}.`;
        if (problems.has(problem)) return;
        problems.add(problem);
        console.warn(`Access Design could not find ${name} in the export.`);
      };
      return {
        async source() {
          const html = textOf(screenPath);
          if (html === undefined) throw new Error(`The export does not contain ${screenPath}.`);
          return html;
        },
        link(url) {
          if (url.origin !== embeddedDesignUrl.origin) return url.href;
          const path = designPathOf(url, embeddedDesignUrl);
          const asset = assetOf(path);
          if (asset !== undefined) return asset + url.hash;
          // Stylesheets are text. `readStyleSheet` reads them at this URL.
          if (textOf(path) === undefined) missing(url, path);
          return url.href;
        },
        async readStyleSheet(url) {
          if (url.protocol === "data:") return (await fetch(url)).text();
          const path = designPathOf(url, embeddedDesignUrl);
          const text = url.origin === embeddedDesignUrl.origin ? textOf(path) : undefined;
          if (text === undefined) missing(url, path);
          return text;
        },
        dependencies: new Set([screenPath]),
        problems: () => [...problems],
      };
    },
  };
}
