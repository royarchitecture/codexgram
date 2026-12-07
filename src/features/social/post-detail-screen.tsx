import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { randomUUID } from "expo-crypto";
import { Image } from "expo-image";
import { router, useFocusEffect, useLocalSearchParams } from "expo-router";
import { VideoView, useVideoPlayer } from "expo-video";
import { type ComponentRef, type ReactNode, useCallback, useRef, useState } from "react";
import { Alert, KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, useWindowDimensions, View } from "react-native";
import { initialWindowMetrics, SafeAreaProvider, useSafeAreaInsets } from "react-native-safe-area-context";

import { api } from "../../../convex/_generated/api";
import { maxCommentLength } from "../../../shared/social";
import { errorMessage, formatDate, liveSocial, personView, postView, useLikeAction, useRequireSocialAccount, useSocialSession } from "@/features/social/live-social";
import { DetailFrame, DetailHeader, MoreButton, Popup, PopupAction, ReplyBar } from "@/features/social/detail-ui";
import { detailRain, eliPosts, explorePosts, feed, mara, profilePosts, type Post, type PreviewComment } from "@/features/social/preview-data";
import { usePreviewSocial } from "@/features/social/social-state";
import { Avatar, colors, Duration, Icon, LoadMore } from "@/features/social/ui";

const previewPosts = new Map([...profilePosts, ...eliPosts, ...explorePosts].map((post) => [post.id, post]));
const coffee = feed.find(({ id }) => id === "coffee");

type RouteParams = { id: string; from?: "home" | "profile"; back?: string; menu?: string; comments?: string; commentMenu?: string };
type CommentActions = {
  add: (body: string, requestId: string) => Promise<unknown>;
  remove: (entry: PreviewComment) => Promise<unknown>;
};
type DetailProps = RouteParams & {
  post?: Post | null; liked: boolean; likeCount: number; likePending?: boolean; commentCount: number;
  entries: PreviewComment[]; commentsLoading?: boolean; moreComments?: ReactNode; ownPost?: boolean; time?: string;
  onLike: () => void; deletePost?: () => Promise<unknown>; commentActions: CommentActions;
  requestCommentAccess?: () => void;
};

export default function PostDetailScreen() {
  const params = useLocalSearchParams<RouteParams>();
  return liveSocial ? <LivePostDetail key={params.id} {...params} /> : <PreviewPostDetail key={params.id} {...params} />;
}

function LivePostDetail(params: RouteParams) {
  const post = useQuery(api.posts.detail, { id: params.id });
  const comments = usePaginatedQuery(api.posts.comments, post ? { postId: post.id } : "skip", { initialNumItems: 12 });
  const like = useLikeAction();
  const add = useMutation(api.posts.addComment);
  const remove = useMutation(api.posts.removeComment);
  const deletePost = useMutation(api.posts.remove);
  const requireAccount = useRequireSocialAccount();
  const { profile } = useSocialSession();
  const destination = { post: params.id, source: params.from };
  const entries = comments.results.map((entry) => ({
    id: entry.id, body: entry.body, own: entry.own,
    author: personView(entry.author), time: formatDate(entry.createdAt),
  }));

  return <PostDetailContent {...params} post={post && postView(post)} liked={post?.liked ?? false}
    likeCount={post?.likeCount ?? 0} commentCount={post?.commentCount ?? 0} likePending={like.pending.has(params.id)}
    ownPost={post?.own} time={post ? formatDate(post.publishedAt) : undefined}
    entries={entries} commentsLoading={comments.status === "LoadingFirstPage"}
    moreComments={comments.status === "CanLoadMore" || comments.status === "LoadingMore" ?
      <LoadMore onPress={() => comments.loadMore(12)} loading={comments.status === "LoadingMore"} /> : undefined}
    requestCommentAccess={profile ? undefined : () => requireAccount({ ...destination, intent: "comment", comments: "1" })}
    onLike={() => {
      if (post && requireAccount({ ...destination, intent: "like" })) void like.setLiked(post, !post.liked);
    }}
    deletePost={post?.own ? () => deletePost({ id: post.id }) : undefined}
    commentActions={{
      add: async (body, requestId) => { if (post) await add({ body, requestId, postId: post.id }); },
      remove: async (entry) => {
        const comment = comments.results.find((item) => item.id === entry.id);
        if (comment?.own) await remove({ id: comment.id });
      },
    }} />;
}

function PreviewPostDetail(params: RouteParams) {
  const { id } = params;
  const { blocked, isLiked, toggleLike, commentsFor, deletedPosts, deletePost, addComment, deleteComment } = usePreviewSocial();
  const post = previewPosts.get(id);
  const visiblePost = !deletedPosts.includes(id) && post && !blocked.includes(post.author.handle) ? post : null;
  const liked = isLiked(id);
  const entries = commentsFor(id).map((entry) => ({ ...entry, own: entry.id.startsWith("local-") || entry.author.handle === mara.handle }));
  const feedPost = feed.find((item) => item.id === id);
  const ownPost = post?.author.handle === mara.handle;

  return <PostDetailContent {...params} post={visiblePost} liked={liked}
    likeCount={(feedPost?.likes ?? 0) + Number(liked) - Number(feedPost?.liked ?? false)} entries={entries}
    commentCount={entries.length} time={feedPost?.time} ownPost={ownPost} onLike={() => toggleLike(id)}
    deletePost={ownPost ? async () => deletePost(id) : undefined}
    commentActions={{ add: async (body) => addComment(id, body), remove: async (entry) => deleteComment(id, entry.id) }} />;
}

function PostDetailContent({
  id, from, back, menu, comments, commentMenu, post: visiblePost, liked, likeCount, likePending, commentCount,
  time, ownPost, onLike, deletePost, entries, commentsLoading, moreComments, commentActions, requestCommentAccess,
}: DetailProps) {
  const [showMenu, setShowMenu] = useState(menu === "1");
  const [showComments, setShowComments] = useState(comments === "1");
  useFocusEffect(useCallback(() => {
    if (comments === "1") setShowComments(true);
  }, [comments]));

  function closeComments() {
    setShowComments(false);
    if (comments === "1") router.setParams({ comments: undefined });
  }

  function askForCommentAccess() {
    closeComments();
    requestAnimationFrame(() => requestCommentAccess?.());
  }

  function confirmDeletion() {
    setShowMenu(false);
    Alert.alert("Delete post?", "This removes the post and its media.", [
      { text: "Cancel", style: "cancel" },
      { text: "Delete", style: "destructive", onPress: () => {
        void deletePost?.().catch((error: unknown) => Alert.alert("Couldn’t delete post", errorMessage(error, "Try again.")));
      } },
    ]);
  }

  const sourceTab = from === "home" ? "/home" : from === "profile" ? "/profile" : undefined;
  const backLabel = from === "home" ? "Home" : from === "profile" || back === "profile" ? "Profile" : "Explore";
  function goBack() {
    if (!sourceTab) return;
    if (router.canGoBack()) router.back();
    router.navigate(sourceTab);
  }

  return (
    <DetailFrame tabs>
      <View className="flex-1">
        <DetailHeader title="Post" backLabel={backLabel} fallback={sourceTab ?? "/explore"} onBack={sourceTab ? goBack : undefined}
          action={visiblePost && (deletePost || !liveSocial) && <MoreButton label="Post options" onPress={() => setShowMenu(!showMenu)} />}
        />
        {visiblePost ? (
          <ScrollView contentContainerStyle={{ width: "100%", maxWidth: 520, alignSelf: "center", paddingHorizontal: 22, paddingTop: 12, paddingBottom: 16 }}>
            <View className="mb-[10px] flex-row items-center gap-[10px]">
              <Pressable accessibilityRole="button" accessibilityLabel={visiblePost.author.name + "’s profile"}
                onPress={() => {
                  if (ownPost) router.navigate("/profile");
                  else router.push({ pathname: "/explore/user/[handle]", params: { handle: visiblePost.author.handle } });
                }}>
                <Avatar person={visiblePost.author} size={42} />
              </Pressable>
              <View className="flex-1">
                <Text className="text-[16px] font-extrabold leading-[20px] text-ink">{visiblePost.author.name}</Text>
                <Text className="text-[13px] leading-[17px] text-slate">@{visiblePost.author.handle}</Text>
              </View>
              {id === "coffee" && <MoreButton label="Post options" onPress={() => setShowMenu(!showMenu)} />}
            </View>
            <View className="overflow-hidden rounded-[16px] bg-[#EEEFEE]" style={{ aspectRatio: id === "coffee" ? 358 / 350 : 358 / 304 }}>
              {visiblePost.videoUri ? <PostVideo uri={visiblePost.videoUri} /> : <Image source={id === "rain" ? detailRain : id === "coffee" ? coffee?.image : visiblePost.image}
                style={{ width: "100%", height: "100%" }} />}
              {!visiblePost.videoUri && visiblePost.duration && <>
                <Pressable accessibilityRole="button" accessibilityLabel="Play video" onPress={() => Alert.alert("Video preview", "This sample contains a cover image.")}
                  className="absolute inset-0 items-center justify-center">
                  <View className="h-[56px] w-[56px] items-center justify-center rounded-full border border-white/60 bg-black/[0.42]">
                    <Icon sf="play.fill" md="play_arrow" size={20} color="white" />
                  </View>
                </Pressable>
                <Duration value={visiblePost.duration} />
              </>}
            </View>
            <View className="mt-[5px] flex-row items-center gap-[15px]">
              <Pressable accessibilityRole="togglebutton" accessibilityLabel={liked ? "Unlike post" : "Like post"}
                accessibilityState={{ checked: liked, disabled: likePending }} disabled={likePending} onPress={onLike} className="min-h-[34px] flex-row items-center gap-[7px]">
                <Icon sf={liked ? "heart.fill" : "heart"} md="favorite" size={19} color={liked ? colors.blue : colors.ink} />
                <Text className="text-[15px] font-bold text-ink">{likeCount}</Text>
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={commentCount + " comments"}
                onPress={() => setShowComments(true)} className="min-h-[34px] flex-row items-center gap-[6px]">
                <Icon sf="ellipsis.bubble" md="chat_bubble" size={17} />
                <Text className="text-[15px] text-ink">{commentCount}</Text>
              </Pressable>
            </View>
            <Text className="mt-[1px] text-[15px] leading-[20px] text-ink">{visiblePost.caption}</Text>
            {time && <Text className="mb-[12px] mt-[3px] text-[13px] leading-[18px] text-slate">{time}</Text>}
            <View className="border-t border-[#E9E9E6] pt-[8px]">
              <View className="mb-[7px] min-h-[30px] flex-row items-center justify-between gap-2">
                <Text accessibilityRole="header" className="text-[17px] font-extrabold text-ink">Comments</Text>
                <Pressable accessibilityRole="button" onPress={() => setShowComments(true)}>
                  <Text className="text-[15px] font-bold text-cobalt">{commentCount ? "View all " + commentCount : "Add a comment"}</Text>
                </Pressable>
              </View>
              {entries.slice(0, 2).map((entry) => <CommentRow key={entry.id} entry={entry} onOptions={() => setShowComments(true)} />)}
            </View>
          </ScrollView>
        ) : <Text className="px-[22px] py-5 text-slate">{visiblePost === undefined ? "Loading post…" : "This post is unavailable."}</Text>}
        {visiblePost && showMenu && (
          <Popup onClose={() => setShowMenu(false)}>
            {deletePost && <PopupAction label="Delete post" destructive onPress={confirmDeletion} />}
            {!liveSocial && !ownPost && <PopupAction label="Report post" onPress={() => {
              setShowMenu(false);
              Alert.alert("Report post", "Reporting is unavailable in this preview.");
            }} />}
          </Popup>
        )}
        {visiblePost && showComments && <CommentsSheet post={visiblePost} showFirstMenu={commentMenu === "1"}
          onClose={closeComments} comments={entries} loading={commentsLoading} more={moreComments}
          actions={commentActions} requestAccess={requestCommentAccess ? askForCommentAccess : undefined} />}
      </View>
    </DetailFrame>
  );
}

function PostVideo({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri);
  return <VideoView player={player} nativeControls style={{ width: "100%", height: "100%" }} contentFit="contain" />;
}

function CommentRow({ entry, onOptions, menu }: { entry: PreviewComment; onOptions?: () => void; menu?: ReactNode }) {
  return (
    <View className="mb-[12px] flex-row items-start gap-[10px]">
      <Avatar person={entry.author} size={34} />
      <View className="min-w-0 flex-1">
        <View className="flex-row flex-wrap items-baseline gap-x-[8px]">
          <Text className="text-[14px] font-extrabold leading-[19px] text-ink">@{entry.author.handle}</Text>
          <Text className="text-[12px] leading-[17px] text-slate">{entry.time}</Text>
        </View>
        <Text className="mt-[2px] text-[14px] leading-[19px] text-ink">{entry.body}</Text>
        {menu}
      </View>
      {onOptions && <Pressable accessibilityRole="button" accessibilityLabel={"Options for comment by " + entry.author.name}
        hitSlop={8} onPress={onOptions} className="min-h-[24px] justify-center">
        <Icon sf="ellipsis" md="more_horiz" size={15} color={colors.slate} />
      </Pressable>}
    </View>
  );
}

type CommentsProps = {
  post: Post; showFirstMenu: boolean; onClose: () => void; comments: PreviewComment[];
  loading?: boolean; more?: ReactNode; actions: CommentActions; requestAccess?: () => void;
};

function CommentsSheet(props: CommentsProps) {
  return (
    <Modal transparent animationType="fade" onRequestClose={props.onClose} statusBarTranslucent navigationBarTranslucent>
      <SafeAreaProvider initialMetrics={initialWindowMetrics}>
        <CommentsPanel {...props} />
      </SafeAreaProvider>
    </Modal>
  );
}

function CommentsPanel({ post, showFirstMenu, onClose, comments, loading, more, actions, requestAccess }: CommentsProps) {
  const { height } = useWindowDimensions();
  const { bottom } = useSafeAreaInsets();
  const bottomPadding = Platform.OS === "ios" ? Math.max(bottom - 13, 0) : bottom;
  const [activeMenu, setActiveMenu] = useState(showFirstMenu ? comments[0]?.id : undefined);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const list = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrollAfterAdding = useRef(false);
  const inFlight = useRef(false);
  const retry = useRef<{ body: string; id: string } | null>(null);

  async function submit() {
    const body = draft.trim();
    if (!body || inFlight.current) return;
    inFlight.current = true;
    setPending(true);
    setError("");
    const attempt = retry.current?.body === body ? retry.current : { body, id: randomUUID() };
    retry.current = attempt;
    try {
      scrollAfterAdding.current = true;
      await actions.add(body, attempt.id);
      retry.current = null;
      setActiveMenu(undefined);
      setDraft("");
    } catch (failure) {
      scrollAfterAdding.current = false;
      setError(errorMessage(failure, "Couldn’t send the comment. Try again."));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  return (
    <KeyboardAvoidingView className="flex-1 justify-end bg-black/35" behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <Pressable accessibilityLabel="Dismiss comments" accessibilityRole="button" onPress={onClose} className="flex-1" />
      <View className="overflow-hidden rounded-t-[23px] bg-white" style={{ height: Math.min(height * 0.488, 510), paddingBottom: bottomPadding }}>
        <View className="mb-[2px] mt-[7px] h-[4px] w-[37px] self-center rounded-full bg-[#D4D6D8]" />
        <View className="h-[49px] flex-row items-center justify-between px-[21px]">
          <Text accessibilityRole="header" className="text-[28px] font-extrabold tracking-[-0.7px] text-ink">Comments</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Close comments" hitSlop={12} onPress={onClose} className="px-[7px]">
            <Icon sf="xmark" md="close" size={17} />
          </Pressable>
        </View>
        <ScrollView ref={list} keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => {
            if (!scrollAfterAdding.current) return;
            scrollAfterAdding.current = false;
            if (liveSocial) list.current?.scrollTo({ y: 0, animated: true });
            else list.current?.scrollToEnd({ animated: true });
          }}
          contentContainerStyle={{ paddingHorizontal: 21 }}
        >
          <View className="mb-[15px] flex-row items-center gap-[10px] rounded-[12px] bg-[#F2F3F7] p-[8px]">
            {post.image && <Image source={post.image} style={{ width: 47, height: 47, borderRadius: 7 }} />}
            <View className="min-w-0 flex-1">
              <Text className="text-[14px] font-extrabold text-ink">@{post.author.handle}</Text>
              <Text className="text-[14px] text-slate">{post.caption}</Text>
            </View>
          </View>
          {loading && <Text className="pb-3 text-slate">Loading comments…</Text>}
          {comments.map((entry) => {
            const own = entry.own === true;
            return (
              <CommentRow key={entry.id} entry={entry} onOptions={own || !liveSocial ? () => setActiveMenu((open) => open === entry.id ? undefined : entry.id) : undefined}
                menu={activeMenu === entry.id && (
                  <View className="mt-[6px] self-start rounded-[9px] border border-[#E4E5E9] bg-white">
                    <PopupAction compact label={own ? "Delete comment" : "Report comment"} destructive={own} onPress={() => {
                      setActiveMenu(undefined);
                      if (own) void actions.remove(entry).catch((failure: unknown) => setError(errorMessage(failure, "Couldn’t delete the comment. Try again.")));
                      else Alert.alert("Report comment", "Reporting is unavailable in this preview.");
                    }} />
                  </View>
                )}
              />
            );
          })}
          {more}
        </ScrollView>
        {!!error && <Text accessibilityRole="alert" className="px-5 py-1 text-[#9D2938]">{error}</Text>}
        {requestAccess ? (
          <Pressable accessibilityRole="button" onPress={requestAccess} className="min-h-[44px] items-center justify-center">
            <Text className="font-bold text-cobalt">Sign in to comment</Text>
          </Pressable>
        ) : <ReplyBar placeholder="Add a comment" value={draft} onChange={setDraft} onSend={() => void submit()}
          maxLength={maxCommentLength} disabled={pending} />}
      </View>
    </KeyboardAvoidingView>
  );
}
