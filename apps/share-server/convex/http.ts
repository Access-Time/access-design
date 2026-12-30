import { httpRouter } from "convex/server";
import { internal } from "./_generated/api";
import { httpAction } from "./_generated/server";
import { createShareId, hasExportMarker, maxShareBytes, shareContentSecurityPolicy, shareLifetimeMs } from "./shareRules";

const sharePathPrefix = "/s/";

const shareHeaders = {
  "Content-Security-Policy": shareContentSecurityPolicy,
  "Cache-Control": "no-store",
};

const missingSharePage = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Share not found</title>
</head>
<body>
<p>This share has expired or does not exist.</p>
</body>
</html>
`;

const createShare = httpAction(async (ctx, request) => {
  const body = await request.arrayBuffer();
  if (body.byteLength > maxShareBytes) return textResponse(413, "The export is larger than 10 MB.");

  const allowed = await ctx.runMutation(internal.rateLimits.consumeShareAllowance, {
    clientIp: clientIp(request),
  });
  if (!allowed) return textResponse(429, "Too many shares, try again later.");

  if (!hasExportMarker(new TextDecoder().decode(body))) return textResponse(400, "The body is not an access-design export.");

  const shareId = createShareId();
  const expiresAt = Date.now() + shareLifetimeMs(process.env.SHARE_LIFETIME_MINUTES);
  const storageId = await ctx.storage.store(new Blob([body], { type: "text/html" }));
  try {
    await ctx.runMutation(internal.shares.create, { shareId, storageId, expiresAt });
  } catch (error) {
    await ctx.storage.delete(storageId);
    throw error;
  }

  const url = `${new URL(request.url).origin}${sharePathPrefix}${shareId}`;
  return Response.json({ url, expiresAt: new Date(expiresAt).toISOString() }, { status: 201 });
});

const serveShare = httpAction(async (ctx, request) => {
  const shareId = new URL(request.url).pathname.slice(sharePathPrefix.length);
  const share = await ctx.runQuery(internal.shares.find, { shareId });
  // A late deletion must not extend the lifetime, so the expiry time decides.
  const file = share !== null && Date.now() < share.expiresAt ? await ctx.storage.get(share.storageId) : null;
  if (file === null) return htmlResponse(404, missingSharePage);
  return htmlResponse(200, await file.arrayBuffer());
});

// Convex replaces any x-forwarded-for value from the client with the one address it saw, so the
// first entry is the client. Checked on a Convex deployment on 2026-12-30.
function clientIp(request: Request): string {
  const forwardedFor = request.headers.get("x-forwarded-for") ?? "";
  return forwardedFor.split(",")[0]?.trim() || "unknown";
}

function htmlResponse(status: number, body: BodyInit): Response {
  return new Response(body, {
    status,
    headers: { "Content-Type": "text/html; charset=utf-8", ...shareHeaders },
  });
}

function textResponse(status: number, message: string): Response {
  return new Response(message, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });
}

const http = httpRouter();

http.route({ path: "/shares", method: "POST", handler: createShare });
http.route({ pathPrefix: sharePathPrefix, method: "GET", handler: serveShare });

export default http;
