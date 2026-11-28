import { stat } from "node:fs/promises";
import { isMissingPath } from "../designFolder/readDesignFolder.js";

export async function checkDesignFolder(designDir: string): Promise<string | undefined> {
  try {
    const info = await stat(designDir);
    return info.isDirectory() ? undefined : `The design folder path is not a folder: ${designDir}`;
  } catch (error) {
    if (isMissingPath(error)) {
      return `Design folder not found: ${designDir}\nCreate the folder yourself, or pass the path of an existing design folder.`;
    }
    throw error;
  }
}
