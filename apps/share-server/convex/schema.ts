import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export default defineSchema({
  shares: defineTable({
    shareId: v.string(),
    storageId: v.id("_storage"),
    expiresAt: v.number(),
  })
    .index("by_shareId", ["shareId"])
    .index("by_expiresAt", ["expiresAt"])
    .index("by_storageId", ["storageId"]),
});
