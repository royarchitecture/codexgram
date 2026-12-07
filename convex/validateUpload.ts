"use node";

import { v } from "convex/values";

import { internalAction } from "./_generated/server";
import { inspectMedia } from "./media";
import { mediaKind } from "./schema";

export const validate = internalAction({
  args: { storageId: v.id("_storage") },
  returns: v.union(v.object({ kind: mediaKind, duration: v.optional(v.number()) }), v.null()),
  handler: async (ctx, { storageId }) => {
    const file = await ctx.storage.get(storageId);
    const media = file && await inspectMedia(file);
    return media ? { kind: media.kind, duration: media.kind === "video" ? media.duration : undefined } : null;
  },
});
