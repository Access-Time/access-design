import type { EmbeddedFiles } from "@access-design/shared/entryDocument";
import { designPathOf, designResourceUrl, embeddedDesignUrl } from "../../lib/designResourceUrl";
import { installEmbeddedFonts } from "../embeddedFonts";
import type { DesignFiles, ScreenFiles } from "./designFiles";

/**
 * Reads the design files that an exported entry document carries. Files
 * resolve against a fixed base, because the page URL of an export can be
 * `about:srcdoc`.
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
      return {
        async source() {
          const html = textOf(screenPath);
          if (html === undefined) throw new Error(`The export does not contain ${screenPath}.`);
          return html;
        },
        link(url) {
          const asset = assetOf(designPathOf(url, embeddedDesignUrl));
          return asset === undefined ? url.href : asset + url.hash;
        },
        async readStyleSheet(url) {
          if (url.protocol === "data:") return (await fetch(url)).text();
          return textOf(designPathOf(url, embeddedDesignUrl));
        },
        dependencies: new Set([screenPath]),
      };
    },
  };
}
