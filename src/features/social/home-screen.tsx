import { usePaginatedQuery } from "convex/react";
import { Image } from "expo-image";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";

import { api } from "../../../convex/_generated/api";
import { formatDate, liveSocial, postView, useLikeAction, useRequireSocialAccount, useSocialSession } from "@/features/social/live-social";
import { feed, type Post } from "@/features/social/preview-data";
import { usePreviewAccount } from "@/features/social/preview-state";
import { usePreviewSocial } from "@/features/social/social-state";
import { Avatar, colors, Duration, Icon, LoadMore, Page } from "@/features/social/ui";

type FeedItem = Post & { liked: boolean; likeCount: number; commentCount: number; time: string; aspect: number };

export default function HomeScreen() {
  return liveSocial ? <LiveHome /> : <PreviewHome />;
}

function LiveHome() {
  const { profile, usernameReady } = useSocialSession();
  const { isSignedIn } = usePreviewAccount();
  const showGuestPreview = __DEV__ && usernameReady && !isSignedIn;
  const canShowFeed = !!profile || showGuestPreview;
  const { results, status, loadMore } = usePaginatedQuery(api.posts.discover,
    canShowFeed ? { scope: profile ? "home" : "explore" } : "skip", { initialNumItems: 12 });
  const like = useLikeAction();
  const requireAccount = useRequireSocialAccount();
  const posts = results.map((post) => ({
    ...postView(post), liked: post.liked, likeCount: post.likeCount, commentCount: post.commentCount,
    time: formatDate(post.publishedAt), aspect: 1,
  }));
  const hasMore = canShowFeed && (status === "CanLoadMore" || status === "LoadingMore");
  return <HomeContent posts={posts} isLive disabledLikes={like.pending} loading={canShowFeed && status === "LoadingFirstPage"}
    more={hasMore ? <LoadMore onPress={() => loadMore(12)} loading={status === "LoadingMore"} /> : undefined}
    onLike={(id) => {
      if (!requireAccount({ from: "home", post: id, source: "home", intent: "like" })) return;
      const post = results.find((item) => item.id === id);
      if (post) void like.setLiked(post, !post.liked);
    }} />;
}

function PreviewHome() {
  const { blocked, isLiked, toggleLike, commentsFor, deletedPosts } = usePreviewSocial();
  const posts = feed.filter(({ id, author }) => !deletedPosts.includes(id) && !blocked.includes(author.handle)).map((post) => {
    const liked = isLiked(post.id);
    return { ...post, liked, likeCount: post.likes + Number(liked) - Number(post.liked), commentCount: commentsFor(post.id).length };
  });
  return <HomeContent posts={posts} onLike={toggleLike} />;
}

function HomeContent({ posts, onLike, disabledLikes, isLive, loading, more }: {
  posts: FeedItem[]; onLike: (id: string) => void; disabledLikes?: ReadonlySet<string>; isLive?: boolean;
  loading?: boolean; more?: React.ReactNode;
}) {
  const { isSignedIn } = usePreviewAccount();
  const requireAccount = useRequireSocialAccount();

  function openPost(id: string, options: { menu?: string; comments?: string } = {}) {
    router.push({ pathname: "/explore/post/[id]", params: { id, from: "home", ...options } });
  }

  function createPost() {
    if (isLive && !requireAccount({ from: "home", intent: "create" })) return;
    if (!isLive && !isSignedIn) {
      router.push({ pathname: "/sign-in", params: { from: "home" } });
      return;
    }
    router.push("/create-post");
  }

  return (
    <Page>
      <View className="min-h-[50px] flex-row items-center justify-between gap-3 border-b border-[#E9E9E6] px-[20px] pb-[6px]">
        <View className="shrink flex-row items-center gap-[9px]">
          <View className="h-[31px] w-[31px] items-center justify-center rounded-[8px] bg-[#3355DB]">
            <View className="absolute h-[6px] w-[6px] rounded-full border-[1.4px] border-white" />
            <Icon sf="viewfinder" md="center_focus_strong" size={18} color="white" />
          </View>
          <Text accessibilityRole="header" className="shrink text-[30px] font-extrabold leading-[36px] tracking-[-1.7px] text-ink">Codexgram</Text>
        </View>
        <Pressable accessibilityRole="button" onPress={createPost} className="min-h-[44px] flex-row items-center gap-[6px] rounded-full bg-[#3355DB] px-[14px] active:opacity-75">
          <Icon sf="plus" md="add" size={13} color="white" />
          <Text className="text-[15px] font-bold text-white">Create</Text>
        </Pressable>
      </View>

      {!posts.length && !more && (loading ? (
        <Text className="px-5 py-5 text-slate">Loading posts…</Text>
      ) : (
        <View className="items-center gap-3 px-5 py-8">
          <Text className="text-center text-[15px] text-slate">Your approved posts and posts from accounts you follow will appear here.</Text>
          <Pressable accessibilityRole="button" onPress={() => router.navigate("/explore")}>
            <Text className="py-2 font-bold text-cobalt">Explore</Text>
          </Pressable>
        </View>
      ))}
      {posts.map((post) => {
        const { liked, likeCount, commentCount } = post;

        return (
          <View key={post.id} className="border-b border-[#E9E9E6] px-[20px] pb-[14px] pt-[12px]">
            <View className="mb-[10px] flex-row items-center gap-[10px]">
              <Pressable accessibilityRole="button" accessibilityLabel={post.author.name + "’s profile"}
                onPress={() => router.push({ pathname: "/explore/user/[handle]", params: { handle: post.author.handle } })}>
                <Avatar person={post.author} size={42} />
              </Pressable>
              <View className="flex-1">
                <Text className="text-[17px] font-bold leading-[21px] text-ink">{post.author.name}</Text>
                <Text className="text-[14px] leading-[18px] text-slate">@{post.author.handle}</Text>
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={"Options for " + post.caption}
                hitSlop={8}
                onPress={() => openPost(post.id, { menu: "1" })}
                className="h-[36px] w-[26px] items-end justify-center"
              >
                <Icon sf="ellipsis" md="more_horiz" size={18} color={colors.slate} />
              </Pressable>
            </View>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={post.caption || (post.videoUri ? "Open video" : "Open photo")}
              onPress={() => openPost(post.id)}
              className={post.duration ? "overflow-hidden rounded-t-[18px]" : "overflow-hidden rounded-[18px]"}
            >
              {post.image ? <Image source={post.image} style={{ width: "100%", aspectRatio: post.aspect }} /> : (
                <View className="items-center justify-center bg-[#EEEFEE]" style={{ aspectRatio: post.aspect }}>
                  <Icon sf="film" md="movie" color={colors.slate} />
                </View>
              )}
              {post.duration && <Duration value={post.duration} top />}
            </Pressable>
            <View className="mt-[7px] flex-row items-center gap-[15px]">
              <Pressable
                accessibilityRole="togglebutton"
                accessibilityLabel={liked ? "Unlike post" : "Like post"}
                accessibilityState={{ checked: liked }}
                disabled={disabledLikes?.has(post.id)} onPress={() => onLike(post.id)}
                className="min-h-[34px] flex-row items-center gap-[7px] px-[2px]"
              >
                <Icon sf={liked ? "heart.fill" : "heart"} md="favorite" size={18} color={liked ? colors.blue : colors.ink} />
                <Text className="text-[15px] font-bold text-ink">{likeCount}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={commentCount + " comments"} onPress={() => openPost(post.id, { comments: "1" })} className="min-h-[34px] flex-row items-center gap-[8px]">
                <Icon sf="ellipsis.bubble" md="chat_bubble" size={18} />
                <Text className="text-[15px] text-ink">{commentCount}</Text>
              </Pressable>
            </View>
            <Text className="mt-[3px] text-[16px] leading-[21px] text-ink">{post.caption}</Text>
            <Text className="mt-[3.5px] text-[13px] leading-[17px] text-slate">{post.time}</Text>
          </View>
        );
      })}
      {!posts.length && more && <Text className="px-5 pt-5 text-slate">No posts on this page.</Text>}
      {more}
    </Page>
  );
}
