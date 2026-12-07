import { useMutation, usePaginatedQuery, useQuery } from "convex/react";
import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { Alert, Pressable, ScrollView, Text, View } from "react-native";

import { api } from "../../../convex/_generated/api";
import { errorMessage, liveSocial, personView, postView, useRequireSocialAccount } from "@/features/social/live-social";
import { DetailFrame, DetailHeader, MoreButton, Popup, PopupAction } from "@/features/social/detail-ui";
import { eli, eliPosts, explorePosts, people, type Person, type Post } from "@/features/social/preview-data";
import { usePreviewSocial } from "@/features/social/social-state";
import { Avatar, colors, Icon, LoadMore, PhotoGrid } from "@/features/social/ui";

export default function PublicProfileScreen() {
  const params = useLocalSearchParams<{ handle: string; menu?: string }>();
  return liveSocial ? <LivePublicProfile key={params.handle} {...params} /> : <PreviewPublicProfile {...params} />;
}

type RouteParams = { handle: string; menu?: string };

function LivePublicProfile({ handle }: RouteParams) {
  const profile = useQuery(api.profiles.byUsername, { username: handle });
  const { results, loadMore, status } = usePaginatedQuery(api.posts.discover,
    profile ? { scope: "profile", authorId: profile.person.id } : "skip", { initialNumItems: 18 });
  const mutate = useMutation(api.profiles.setFollowing);
  const requireAccount = useRequireSocialAccount();
  const [pending, setPending] = useState(false);
  const inFlight = useRef(false);

  async function toggleFollow() {
    if (!profile || inFlight.current || !requireAccount({ handle, intent: "follow" })) return;
    inFlight.current = true;
    setPending(true);
    try {
      await mutate({ profileId: profile.person.id, following: !profile.following });
    } catch (error) {
      Alert.alert("Couldn’t update follow", errorMessage(error, "Try again."));
    } finally {
      inFlight.current = false;
      setPending(false);
    }
  }

  const person = profile?.person;
  return <PublicProfileContent handle={handle} person={person && personView(person)}
    following={profile?.following ?? false} own={profile?.own} pending={pending}
    posts={results.map(postView)} bio={person?.bio} postCount={person?.postCount ?? 0}
    followerCount={person?.followerCount ?? 0} followingCount={person?.followingCount ?? 0}
    loading={profile === undefined} postsLoading={status === "LoadingFirstPage"}
    more={status === "CanLoadMore" || status === "LoadingMore" ?
      <LoadMore loading={status === "LoadingMore"} onPress={() => loadMore(18)} /> : undefined}
    toggleFollow={() => void toggleFollow()} />;
}

function PreviewPublicProfile({ handle, menu }: RouteParams) {
  const { blocked, follows, toggleBlock, toggleFollow, deletedPosts } = usePreviewSocial();
  const person = people.find((account) => account.handle === handle);
  const following = follows.includes(handle);
  const isEli = handle === eli.handle;
  const posts = (isEli ? eliPosts : explorePosts.filter(({ author }) => author.handle === handle)).filter(({ id }) => !deletedPosts.includes(id));
  return <PublicProfileContent handle={handle} menu={menu} person={person} posts={posts} postCount={posts.length}
    bio={isEli ? "Coffee, good light, and the long way home." : undefined} following={following}
    followerCount={(isEli ? 127 : 0) + Number(following)} followingCount={isEli ? 74 : 0}
    isBlocked={blocked.includes(handle)} toggleFollow={() => toggleFollow(handle)} toggleBlock={() => toggleBlock(handle)} />;
}

function PublicProfileContent({ handle, menu, person, bio, posts, postCount, followerCount, followingCount, following,
  own, pending, loading, postsLoading, isBlocked, more, toggleFollow, toggleBlock }: RouteParams & {
  person?: Person; bio?: string; posts: Post[]; postCount: number; followerCount: number; followingCount: number;
  following: boolean; own?: boolean; pending?: boolean; loading?: boolean; postsLoading?: boolean; isBlocked?: boolean;
  more?: React.ReactNode; toggleFollow: () => void; toggleBlock?: () => void;
}) {
  const [showMenu, setShowMenu] = useState(menu === "1");
  return (
    <DetailFrame tabs>
      <View className="flex-1">
        <DetailHeader title={person ? "@" + person.handle : "Profile"} backLabel="Explore"
          action={person && toggleBlock && <MoreButton label="Profile options" onPress={() => setShowMenu(!showMenu)} />}
        />
        {person ? (
          <ScrollView contentContainerStyle={{ paddingHorizontal: 22, paddingTop: 15, paddingBottom: 20, width: "100%", maxWidth: 520, alignSelf: "center" }}>
            <View className="flex-row items-center gap-[14px]">
              <Avatar person={person} size={77} />
              <View className="flex-1">
                <Text className="text-[27px] font-extrabold leading-[33px] tracking-[-0.75px] text-ink">{person.name}</Text>
                <Text className="mt-[2px] text-[15px] leading-[20px] text-slate">@{person.handle}</Text>
              </View>
            </View>
            {!!bio && <Text className="mt-[13px] text-[16px] leading-[22px] text-ink">{bio}</Text>}
            {isBlocked ? <Text className="mt-5 text-slate">You blocked this account.</Text> : (
              <>
                <View className="mt-[12px] min-h-[67px] flex-row items-center border-y border-[#E9E9E6]">
                  {[
                    { label: "Posts", count: postCount },
                    { label: "Followers", count: followerCount },
                    { label: "Following", count: followingCount },
                  ].map(({ label, count }, index) => (
                    <View key={label} className={"flex-1 items-center " + (index ? "border-l border-[#E9E9E6]" : "")}>
                      <Text className="text-[21px] font-extrabold leading-[26px] text-ink">{count}</Text>
                      <Text className="text-[13px] font-semibold leading-[17px] text-slate">{label}</Text>
                    </View>
                  ))}
                </View>
                {!own && <View className="mb-[17px] mt-[13px] flex-row gap-[8px]">
                  <Pressable accessibilityRole="togglebutton" accessibilityState={{ checked: following }} disabled={pending} onPress={toggleFollow}
                    className="min-h-[44px] flex-1 flex-row items-center justify-center gap-2 rounded-full border border-[#E1E1DB] px-2 active:opacity-70">
                    {following && <Icon sf="checkmark" md="check" size={14} />}
                    <Text className="text-[15px] font-bold text-ink">{pending ? "Updating…" : following ? "Following" : "Follow"}</Text>
                  </Pressable>
                  {toggleBlock && <Pressable accessibilityRole="button" onPress={() => router.push({ pathname: "/direct-message", params: { handle, from: "explore" } })}
                    className="min-h-[44px] flex-1 flex-row items-center justify-center gap-2 rounded-full bg-[#EDF0FF] px-2 active:opacity-70">
                    <Icon sf="ellipsis.bubble" md="chat_bubble" size={15} color={colors.cobalt} />
                    <Text className="text-[15px] font-bold text-cobalt">Message</Text>
                  </Pressable>}
                </View>}
                {posts.length ? <PhotoGrid posts={posts} ratio={116 / 138} onSelect={({ id }) => {
                  router.push({ pathname: "/explore/post/[id]", params: { id, back: "profile" } });
                }} /> : <Text className="py-4 text-center text-slate">{postsLoading ? "Loading posts…" : "No posts yet."}</Text>}
                {more}
              </>
            )}
          </ScrollView>
        ) : <Text className="px-[22px] py-5 text-slate">{loading ? "Loading profile…" : "This profile could not be found."}</Text>}
        {person && showMenu && toggleBlock && (
          <Popup onClose={() => setShowMenu(false)}>
            <PopupAction label="Report" onPress={() => { setShowMenu(false); Alert.alert("Report profile", "Reporting is unavailable in this preview."); }} />
            <View className="border-t border-[#E9E9E6]">
              <PopupAction label={isBlocked ? "Unblock" : "Block"} destructive onPress={() => { toggleBlock(); setShowMenu(false); }} />
            </View>
          </Popup>
        )}
      </View>
    </DetailFrame>
  );
}
