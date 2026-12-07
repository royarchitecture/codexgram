import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const postStatus = v.union(
  v.literal("pending"), v.literal("approved"), v.literal("rejected"), v.literal("deleted"),
);
export const mediaKind = v.union(v.literal("photo"), v.literal("video"));

export default defineSchema({
  profiles: defineTable({
    tokenIdentifier: v.string(),
    username: v.string(),
    name: v.string(),
    bio: v.string(),
    postCount: v.number(),
    followerCount: v.number(),
    followingCount: v.number(),
  }).index("by_tokenIdentifier", ["tokenIdentifier"]).index("by_username", ["username"]),
  follows: defineTable({
    followerId: v.id("profiles"),
    followedId: v.id("profiles"),
  }).index("by_followerId_and_followedId", ["followerId", "followedId"]),
  posts: defineTable({
    authorId: v.id("profiles"),
    requestId: v.string(),
    caption: v.string(),
    status: postStatus,
    publishedAt: v.optional(v.number()),
    mediaId: v.id("_storage"),
    thumbnailId: v.optional(v.id("_storage")),
    kind: mediaKind,
    duration: v.optional(v.number()),
    likeCount: v.number(),
    commentCount: v.number(),
  }).index("by_status_and_publishedAt", ["status", "publishedAt"])
    .index("by_authorId_and_status_and_publishedAt", ["authorId", "status", "publishedAt"])
    .index("by_authorId_and_requestId", ["authorId", "requestId"])
    .index("by_authorId", ["authorId"]),
  likes: defineTable({
    profileId: v.id("profiles"),
    postId: v.id("posts"),
  }).index("by_postId_and_profileId", ["postId", "profileId"]),
  comments: defineTable({
    authorId: v.id("profiles"),
    postId: v.id("posts"),
    requestId: v.string(),
    body: v.string(),
    deleted: v.boolean(),
  }).index("by_postId_and_deleted", ["postId", "deleted"])
    .index("by_authorId_and_requestId", ["authorId", "requestId"]),
});
