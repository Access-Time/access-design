import { reportCommandError } from "./commandErrors.js";
import { createExportDocument, screenCountText } from "./createExportDocument.js";
import type { ShareArguments } from "./createProgram.js";

/** The production deployment of the public share server, Convex project `access-design-share`. */
const publicShareServer = "https://savory-mastiff-837.convex.site";
const maxShareBytes = 10 * 1024 * 1024;
// Sends 10 MB at 0.14 Mbit/s, and still stops an upload to a server that never answers.
const defaultUploadTimeoutMs = 10 * 60_000;

const tooLarge = "The export is larger than 10 MB. Share fewer screens.";
const notAvailable = "The share server is not available. Try again later, or use --server.";
const tooSlow = "The upload took too long. Check your connection, or share fewer screens.";
const statusMessages = new Map([
  [413, tooLarge],
  [429, "Too many shares, try again later."],
  [400, "The share server accepts only files from access-design export."],
]);

export interface ShareOptions extends ShareArguments {
  studioDir: string;
  env: Readonly<Record<string, string | undefined>>;
  /** Replaces the public share server, so that tests never contact it. */
  defaultServer?: string;
  /** Replaces the upload timeout, so that tests do not wait for it. */
  uploadTimeoutMs?: number;
}

export async function shareCommand(options: ShareOptions): Promise<number> {
  const document = await createExportDocument(options.designDir, options.selectors, options.studioDir);
  if ("problem" in document) return reportCommandError(document.problem);
  if (Buffer.byteLength(document.html, "utf8") > maxShareBytes) return reportCommandError(tooLarge);

  // An empty value counts as unset, as scripts and CI systems often give "" for an unset variable.
  const server = options.server || options.env.ACCESS_DESIGN_SHARE_URL || options.defaultServer || publicShareServer;
  let response: Response;
  try {
    response = await fetch(`${server.replace(/\/+$/, "")}/shares`, {
      method: "POST",
      headers: { "Content-Type": "text/html" },
      body: document.html,
      signal: AbortSignal.timeout(options.uploadTimeoutMs ?? defaultUploadTimeoutMs),
    });
  } catch (error) {
    return reportCommandError(error instanceof Error && error.name === "TimeoutError" ? tooSlow : notAvailable);
  }
  const share = response.status === 201 ? parseShare(await response.json().catch(() => undefined)) : undefined;
  if (!share) return reportCommandError(statusMessages.get(response.status) ?? notAvailable);

  const minutes = Math.round((share.expiresAt.getTime() - Date.now()) / 60_000);
  const minutesText = minutes === 1 ? "1 minute" : `${minutes} minutes`;
  console.log(`Shared ${screenCountText(document.screenCount)}. Anyone with the link can open it until ${expiryText(share.expiresAt)} (${minutesText}).`);
  console.log(share.url);
  console.log("Do not share confidential work.");
  return 0;
}

function expiryText(expiresAt: Date): string {
  const time = expiresAt.toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
  if (expiresAt.toDateString() === new Date().toDateString()) return time;
  return `${expiresAt.toLocaleDateString(undefined, { month: "short", day: "numeric" })}, ${time}`;
}

function parseShare(value: unknown): { url: string; expiresAt: Date } | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { url, expiresAt } = value as Record<string, unknown>;
  if (typeof url !== "string" || typeof expiresAt !== "string") return undefined;
  const time = new Date(expiresAt);
  return Number.isNaN(time.getTime()) ? undefined : { url, expiresAt: time };
}
