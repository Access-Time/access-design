import { HOUR, RateLimiter } from "@convex-dev/rate-limiter";
import { v } from "convex/values";
import { components } from "./_generated/api";
import { internalMutation } from "./_generated/server";

const rateLimiter = new RateLimiter(components.rateLimiter, {
  sharesPerClient: { kind: "fixed window", rate: 10, period: HOUR },
  sharesInTotal: { kind: "fixed window", rate: 200, period: 24 * HOUR },
});

// Checks both limits before it consumes either, so a refused share uses no allowance.
export const consumeShareAllowance = internalMutation({
  args: { clientIp: v.string() },
  handler: async (ctx, { clientIp }) => {
    const perClient = await rateLimiter.check(ctx, "sharesPerClient", { key: clientIp });
    const inTotal = await rateLimiter.check(ctx, "sharesInTotal");
    if (!perClient.ok || !inTotal.ok) return false;
    await rateLimiter.limit(ctx, "sharesPerClient", { key: clientIp, throws: true });
    await rateLimiter.limit(ctx, "sharesInTotal", { throws: true });
    return true;
  },
});
