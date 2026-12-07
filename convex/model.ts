import { ConvexError, v } from "convex/values";

import type { Doc, Id } from "./_generated/dataModel";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import { mediaKind } from "./schema";

export const publicProfile = v.object({
  id: v.id("profiles"), username: v.string(), name: v.string(), bio: v.string(),
  postCount: v.number(), followerCount: v.number(), followingCount: v.number(),
});

export const publicPost = v.object({
  id: v.id("posts"), author: publicProfile, caption: v.string(), url: v.string(),
  thumbnailUrl: v.union(v.string(), v.null()), kind: mediaKind,
  duration: v.optional(v.number()), publishedAt: v.number(), likeCount: v.number(),
  commentCount: v.number(), liked: v.boolean(), own: v.boolean(),
});

export function profileView(profile: Doc<"profiles">) {
  return {
    id: profile._id, username: profile.username, name: profile.name, bio: profile.bio,
    postCount: profile.postCount, followerCount: profile.followerCount, followingCount: profile.followingCount,
  };
}

export async function viewerProfile(ctx: QueryCtx | MutationCtx) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  return ctx.db.query("profiles").withIndex("by_tokenIdentifier", (q) =>
    q.eq("tokenIdentifier", identity.tokenIdentifier),
  ).unique();
}

export async function requireProfile(ctx: QueryCtx | MutationCtx) {
  const profile = await viewerProfile(ctx);
  if (!profile) throw new ConvexError("Sign in and choose a username to continue.");
  return profile;
}

export function followBetween(ctx: QueryCtx | MutationCtx, followerId: Id<"profiles">, followedId: Id<"profiles">) {
  return ctx.db.query("follows").withIndex("by_followerId_and_followedId", (q) =>
    q.eq("followerId", followerId).eq("followedId", followedId),
  ).unique();
}

export function likeFor(ctx: QueryCtx | MutationCtx, postId: Id<"posts">, profileId: Id<"profiles">) {
  return ctx.db.query("likes").withIndex("by_postId_and_profileId", (q) =>
    q.eq("postId", postId).eq("profileId", profileId),
  ).unique();
}

export function validRequestId(id: string) {
  return /^[a-z0-9-]{16,64}$/i.test(id);
}

export async function postView(ctx: QueryCtx, post: Doc<"posts">, viewer: Doc<"profiles"> | null) {
  const [author, url, thumbnailUrl, like] = await Promise.all([
    ctx.db.get("profiles", post.authorId),
    ctx.storage.getUrl(post.mediaId),
    post.thumbnailId ? ctx.storage.getUrl(post.thumbnailId) : null,
    viewer ? likeFor(ctx, post._id, viewer._id) : null,
  ]);
  if (!author || !url || post.publishedAt === undefined) return null;
  return {
    id: post._id, author: profileView(author), caption: post.caption, url, thumbnailUrl,
    kind: post.kind, duration: post.duration, publishedAt: post.publishedAt,
    likeCount: post.likeCount, commentCount: post.commentCount, liked: !!like,
    own: viewer?._id === author._id,
  };
}
