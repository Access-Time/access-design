import { v } from "convex/values";
import type { Doc } from "./_generated/dataModel";
import { internal } from "./_generated/api";
import { internalMutation, internalQuery, type MutationCtx, type QueryCtx } from "./_generated/server";

const sweepBatchSize = 100;
// An upload can stop after it stores the file and before it adds the row. An upload takes seconds,
// so a file with no row an hour after it was stored is lost.
const lostFileAgeMs = 60 * 60_000;

export const create = internalMutation({
  args: { shareId: v.string(), storageId: v.id("_storage"), expiresAt: v.number() },
  handler: async (ctx, share) => {
    await ctx.db.insert("shares", share);
    await ctx.scheduler.runAt(share.expiresAt, internal.shares.remove, { shareId: share.shareId });
  },
});

export const find = internalQuery({
  args: { shareId: v.string() },
  handler: async (ctx, { shareId }) => findShare(ctx, shareId),
});

export const remove = internalMutation({
  args: { shareId: v.string() },
  handler: async (ctx, { shareId }) => {
    const share = await findShare(ctx, shareId);
    if (share !== null) await deleteShare(ctx, share);
  },
});

export const deleteExpired = internalMutation({
  args: {},
  handler: async (ctx) => {
    const expired = await ctx.db
      .query("shares")
      .withIndex("by_expiresAt", (q) => q.lte("expiresAt", Date.now()))
      .take(sweepBatchSize);
    for (const share of expired) await deleteShare(ctx, share);
    if (expired.length === sweepBatchSize) await ctx.scheduler.runAfter(0, internal.shares.deleteExpired, {});
  },
});

export const deleteLostFiles = internalMutation({
  args: { storedBefore: v.optional(v.number()), cursor: v.optional(v.string()) },
  handler: async (ctx, args) => {
    // Later pages keep the first page's cutoff, so that every page reads the same query.
    const storedBefore = args.storedBefore ?? Date.now() - lostFileAgeMs;
    const page = await ctx.db.system
      .query("_storage")
      .withIndex("by_creation_time", (q) => q.lt("_creationTime", storedBefore))
      .paginate({ numItems: sweepBatchSize, cursor: args.cursor ?? null });
    for (const file of page.page) {
      const share = await ctx.db
        .query("shares")
        .withIndex("by_storageId", (q) => q.eq("storageId", file._id))
        .first();
      if (share === null) await ctx.storage.delete(file._id);
    }
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.shares.deleteLostFiles, { storedBefore, cursor: page.continueCursor });
    }
  },
});

async function deleteShare(ctx: MutationCtx, share: Doc<"shares">) {
  // The file can already be gone if an earlier attempt removed it before a failure.
  if ((await ctx.db.system.get(share.storageId)) !== null) await ctx.storage.delete(share.storageId);
  await ctx.db.delete(share._id);
}

function findShare(ctx: QueryCtx, shareId: string) {
  return ctx.db
    .query("shares")
    .withIndex("by_shareId", (q) => q.eq("shareId", shareId))
    .unique();
}
