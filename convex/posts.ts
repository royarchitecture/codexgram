import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { ConvexError, v } from "convex/values";

import { maxCaptionLength, maxCommentLength, maxVideoDuration } from "../shared/social";
import type { Doc } from "./_generated/dataModel";
import { internalMutation, internalQuery, mutation, query } from "./_generated/server";
import {
  followBetween, likeFor, postView, profileView, publicPost, publicProfile, requireProfile,
  validRequestId, viewerProfile,
} from "./model";
import schema, { mediaKind } from "./schema";

function present<T>(value: T | null): value is T {
  return value !== null;
}

export const discover = query({
  args: {
    paginationOpts: paginationOptsValidator,
    scope: v.union(v.literal("explore"), v.literal("home"), v.literal("profile")),
    authorId: v.optional(v.id("profiles")),
  },
  returns: paginationResultValidator(publicPost),
  handler: async (ctx, { paginationOpts, scope, authorId }) => {
    const viewer = await viewerProfile(ctx);
    if ((scope === "home" && !viewer) || (scope === "profile" && !authorId)) {
      return { page: [], isDone: true, continueCursor: "" };
    }
    const profileAuthor = scope === "profile" ? authorId : undefined;
    const feedAuthor = scope === "home" && viewer?.followingCount === 0 ? viewer._id : profileAuthor;
    const posts = (feedAuthor ? ctx.db.query("posts")
      .withIndex("by_authorId_and_status_and_publishedAt", (q) =>
        q.eq("authorId", feedAuthor).eq("status", "approved"),
      ) : ctx.db.query("posts").withIndex("by_status_and_publishedAt", (q) => q.eq("status", "approved")))
      .order("desc");
    const result = await posts.paginate(paginationOpts);

    const following = new Map<Doc<"profiles">["_id"], Promise<boolean>>();
    const page = await Promise.all(result.page.map(async (post) => {
      if (scope === "home" && viewer && post.authorId !== viewer._id) {
        let follows = following.get(post.authorId);
        if (!follows) {
          follows = followBetween(ctx, viewer._id, post.authorId).then(Boolean);
          following.set(post.authorId, follows);
        }
        if (!(await follows)) return null;
      }
      return postView(ctx, post, viewer);
    }));
    return { ...result, page: page.filter(present) };
  },
});

export const detail = query({
  args: { id: v.string() },
  returns: v.union(publicPost, v.null()),
  handler: async (ctx, { id }) => {
    const postId = ctx.db.normalizeId("posts", id);
    if (!postId) return null;
    const post = await ctx.db.get("posts", postId);
    if (post?.status !== "approved") return null;
    return postView(ctx, post, await viewerProfile(ctx));
  },
});

const submission = v.object({
  id: v.id("posts"),
  caption: v.string(),
  kind: mediaKind,
  status: v.union(v.literal("pending"), v.literal("approved"), v.literal("rejected")),
});

export const submissions = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(submission),
  handler: async (ctx, { paginationOpts }) => {
    const viewer = await viewerProfile(ctx);
    if (!viewer) return { page: [], isDone: true, continueCursor: "" };

    const result = await ctx.db.query("posts").withIndex("by_authorId", (q) =>
      q.eq("authorId", viewer._id),
    ).order("desc").paginate(paginationOpts);
    return {
      ...result,
      page: result.page.flatMap(({ _id: id, caption, kind, status }) =>
        status === "deleted" ? [] : [{ id, caption, kind, status }],
      ),
    };
  },
});

export const uploadTarget = internalQuery({
  args: { requestId: v.string() },
  returns: v.object({ authorId: v.id("profiles"), existingId: v.union(v.id("posts"), v.null()) }),
  handler: async (ctx, { requestId }) => {
    const viewer = await requireProfile(ctx);
    const existing = await ctx.db.query("posts").withIndex("by_authorId_and_requestId", (q) =>
      q.eq("authorId", viewer._id).eq("requestId", requestId),
    ).unique();
    return { authorId: viewer._id, existingId: existing?._id ?? null };
  },
});

export const saveSubmission = internalMutation({
  args: {
    authorId: v.id("profiles"), requestId: v.string(), caption: v.string(), mediaId: v.id("_storage"),
    thumbnailId: v.optional(v.id("_storage")), kind: mediaKind, duration: v.optional(v.number()),
  },
  returns: v.object({ id: v.id("posts"), created: v.boolean() }),
  handler: async (ctx, args) => {
    const viewer = await requireProfile(ctx);
    if (viewer._id !== args.authorId) throw new ConvexError("Please sign in again.");
    if (args.caption.length > maxCaptionLength || !validRequestId(args.requestId)) {
      throw new ConvexError("Invalid submission.");
    }
    const existing = await ctx.db.query("posts").withIndex("by_authorId_and_requestId", (q) =>
      q.eq("authorId", viewer._id).eq("requestId", args.requestId),
    ).unique();
    if (existing) return { id: existing._id, created: false };
    const id = await ctx.db.insert("posts", { ...args, status: "pending", likeCount: 0, commentCount: 0 });
    return { id, created: true };
  },
});

export const reviewQueue = internalQuery({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(schema.doc("posts")),
  handler: (ctx, { paginationOpts }) => ctx.db.query("posts")
    .withIndex("by_status_and_publishedAt", (q) => q.eq("status", "pending"))
    .paginate(paginationOpts),
});

export const review = internalMutation({
  args: { id: v.id("posts"), decision: v.union(v.literal("approved"), v.literal("rejected")) },
  returns: v.null(),
  handler: async (ctx, { id, decision }) => {
    const post = await ctx.db.get("posts", id);
    if (post?.status === decision) return null;
    if (post?.status !== "pending") throw new ConvexError("This submission is no longer pending.");
    if (decision === "rejected") {
      await ctx.db.patch("posts", id, { status: "rejected" });
      return null;
    }

    const [author, media] = await Promise.all([
      ctx.db.get("profiles", post.authorId),
      ctx.db.system.get("_storage", post.mediaId),
    ]);
    if (!author || !media || (post.kind === "video" && (!post.duration || post.duration > maxVideoDuration))) {
      throw new ConvexError("This submission has invalid or missing media.");
    }
    await ctx.db.patch("posts", id, { status: "approved", publishedAt: Date.now() });
    await ctx.db.patch("profiles", author._id, { postCount: author.postCount + 1 });
    return null;
  },
});

export const privateMedia = internalQuery({
  args: { id: v.string() },
  returns: v.union(v.id("_storage"), v.null()),
  handler: async (ctx, { id }) => {
    const postId = ctx.db.normalizeId("posts", id);
    const viewer = await viewerProfile(ctx);
    if (!postId || !viewer) return null;
    const post = await ctx.db.get("posts", postId);
    return post && post.status !== "deleted" && post.authorId === viewer._id ? post.mediaId : null;
  },
});

export const remove = mutation({
  args: { id: v.id("posts") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const viewer = await requireProfile(ctx);
    const post = await ctx.db.get("posts", id);
    if (!post || post.authorId !== viewer._id) throw new ConvexError("This post is unavailable.");
    if (post.status === "deleted") return null;

    await ctx.storage.delete(post.mediaId);
    if (post.thumbnailId) await ctx.storage.delete(post.thumbnailId);
    await ctx.db.patch("posts", id, { status: "deleted", caption: "" });
    if (post.status === "approved") {
      await ctx.db.patch("profiles", viewer._id, { postCount: viewer.postCount - 1 });
    }
    return null;
  },
});

export const setLiked = mutation({
  args: { postId: v.id("posts"), liked: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { postId, liked }) => {
    const viewer = await requireProfile(ctx);
    const post = await ctx.db.get("posts", postId);
    if (post?.status !== "approved") throw new ConvexError("This post is unavailable.");
    const existing = await likeFor(ctx, postId, viewer._id);
    if (liked === !!existing) return null;
    if (existing) await ctx.db.delete("likes", existing._id);
    else await ctx.db.insert("likes", { postId, profileId: viewer._id });
    await ctx.db.patch("posts", postId, { likeCount: post.likeCount + (liked ? 1 : -1) });
    return null;
  },
});

const commentView = v.object({
  id: v.id("comments"), author: publicProfile, body: v.string(), createdAt: v.number(), own: v.boolean(),
});

export const comments = query({
  args: { postId: v.id("posts"), paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(commentView),
  handler: async (ctx, { postId, paginationOpts }) => {
    const post = await ctx.db.get("posts", postId);
    if (post?.status !== "approved") return { page: [], isDone: true, continueCursor: "" };
    const viewer = await viewerProfile(ctx);
    const result = await ctx.db.query("comments").withIndex("by_postId_and_deleted", (q) =>
      q.eq("postId", postId).eq("deleted", false),
    ).order("desc").paginate(paginationOpts);

    const page = await Promise.all(result.page.map(async (comment) => {
      const author = await ctx.db.get("profiles", comment.authorId);
      return author ? {
        id: comment._id, author: profileView(author), body: comment.body,
        createdAt: comment._creationTime, own: viewer?._id === author._id,
      } : null;
    }));
    return { ...result, page: page.filter(present) };
  },
});

export const addComment = mutation({
  args: { postId: v.id("posts"), body: v.string(), requestId: v.string() },
  returns: v.id("comments"),
  handler: async (ctx, { postId, requestId, body }) => {
    const viewer = await requireProfile(ctx);
    const post = await ctx.db.get("posts", postId);
    if (post?.status !== "approved") throw new ConvexError("This post is unavailable.");
    const text = body.trim();
    if (!text || text.length > maxCommentLength || !validRequestId(requestId)) {
      throw new ConvexError("Write a comment up to 500 characters.");
    }
    const existing = await ctx.db.query("comments").withIndex("by_authorId_and_requestId", (q) =>
      q.eq("authorId", viewer._id).eq("requestId", requestId),
    ).unique();
    if (existing) {
      if (existing.postId !== postId) throw new ConvexError("Try sending the comment again.");
      return existing._id;
    }

    const id = await ctx.db.insert("comments", { postId, authorId: viewer._id, requestId, body: text, deleted: false });
    await ctx.db.patch("posts", postId, { commentCount: post.commentCount + 1 });
    return id;
  },
});

export const removeComment = mutation({
  args: { id: v.id("comments") },
  returns: v.null(),
  handler: async (ctx, { id }) => {
    const viewer = await requireProfile(ctx);
    const comment = await ctx.db.get("comments", id);
    if (!comment || comment.authorId !== viewer._id) throw new ConvexError("This comment is unavailable.");
    if (comment.deleted) return null;

    await ctx.db.patch("comments", id, { deleted: true, body: "" });
    const post = await ctx.db.get("posts", comment.postId);
    if (post?.status === "approved") {
      await ctx.db.patch("posts", post._id, { commentCount: post.commentCount - 1 });
    }
    return null;
  },
});
