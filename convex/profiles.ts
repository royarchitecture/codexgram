import { ConvexError, v } from "convex/values";

import { usernamePattern } from "../shared/social";
import { mutation, query } from "./_generated/server";
import { followBetween, profileView, publicProfile, requireProfile, viewerProfile } from "./model";

export const me = query({
  args: {},
  returns: v.union(publicProfile, v.null()),
  handler: async (ctx) => {
    const profile = await viewerProfile(ctx);
    return profile ? profileView(profile) : null;
  },
});

export const availability = query({
  args: { username: v.string() },
  returns: v.boolean(),
  handler: async (ctx, { username }) => usernamePattern.test(username) &&
    !(await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", username)).unique()),
});

export const claim = mutation({
  args: { username: v.string() },
  returns: publicProfile,
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw new ConvexError("Sign in to choose a username.");
    const existing = await viewerProfile(ctx);
    if (existing) return profileView(existing);

    const username = args.username.trim().toLowerCase();
    if (!usernamePattern.test(username)) throw new ConvexError("Use 3–24 letters, numbers, or underscores.");
    const taken = await ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", username)).unique();
    if (taken) throw new ConvexError("That username is taken.");

    const profile = {
      username, name: (identity.name?.trim() || username).slice(0, 60),
      bio: "", postCount: 0, followerCount: 0, followingCount: 0,
    };
    const id = await ctx.db.insert("profiles", { ...profile, tokenIdentifier: identity.tokenIdentifier });
    return { ...profile, id };
  },
});

export const update = mutation({
  args: { name: v.string(), bio: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const profile = await requireProfile(ctx);
    const name = args.name.trim();
    const bio = args.bio.trim();
    if (!name || name.length > 60 || bio.length > 160) {
      throw new ConvexError("Use a display name up to 60 characters and a bio up to 160.");
    }
    await ctx.db.patch("profiles", profile._id, { name, bio });
    return null;
  },
});

export const byUsername = query({
  args: { username: v.string() },
  returns: v.union(v.object({ person: publicProfile, following: v.boolean(), own: v.boolean() }), v.null()),
  handler: async (ctx, { username }) => {
    const [profile, viewer] = await Promise.all([
      ctx.db.query("profiles").withIndex("by_username", (q) => q.eq("username", username)).unique(),
      viewerProfile(ctx),
    ]);
    if (!profile) return null;
    const following = viewer ? !!(await followBetween(ctx, viewer._id, profile._id)) : false;
    return { person: profileView(profile), following, own: viewer?._id === profile._id };
  },
});

export const search = query({
  args: { prefix: v.string() },
  returns: v.array(publicProfile),
  handler: async (ctx, { prefix }) => {
    if (!/^[a-z0-9_]{1,24}$/.test(prefix)) return [];
    const profiles = await ctx.db.query("profiles").withIndex("by_username", (q) =>
      q.gte("username", prefix).lt("username", prefix + "\uffff"),
    ).take(20);
    return profiles.map(profileView);
  },
});

export const setFollowing = mutation({
  args: { profileId: v.id("profiles"), following: v.boolean() },
  returns: v.null(),
  handler: async (ctx, { profileId, following }) => {
    const viewer = await requireProfile(ctx);
    if (viewer._id === profileId) throw new ConvexError("You can’t follow yourself.");
    const profile = await ctx.db.get("profiles", profileId);
    if (!profile) throw new ConvexError("This profile is unavailable.");
    const existing = await followBetween(ctx, viewer._id, profileId);
    if (following === !!existing) return null;

    if (existing) await ctx.db.delete("follows", existing._id);
    else await ctx.db.insert("follows", { followerId: viewer._id, followedId: profileId });
    const change = following ? 1 : -1;
    await ctx.db.patch("profiles", viewer._id, { followingCount: viewer.followingCount + change });
    await ctx.db.patch("profiles", profileId, { followerCount: profile.followerCount + change });
    return null;
  },
});
