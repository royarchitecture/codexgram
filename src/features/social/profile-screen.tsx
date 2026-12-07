import { useMutation, usePaginatedQuery } from "convex/react";
import { Image, type ImageSource } from "expo-image";
import { router, useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { Alert, Pressable, ScrollView, Text, TextInput, View } from "react-native";

import { api } from "../../../convex/_generated/api";
import { errorMessage, liveSocial, personView, postView, useRequireSocialAccount, useSocialSession } from "@/features/social/live-social";
import { usePreviewAccount } from "@/features/social/preview-state";
import { mara, profilePosts, type Person, type Post } from "@/features/social/preview-data";
import { usePreviewSocial } from "@/features/social/social-state";
import { Avatar, colors, Icon, LoadMore, Page, PageHeading, PhotoGrid, Sheet } from "@/features/social/ui";

const initialProfile = { name: mara.name, bio: "Coastlines, quiet mornings, photographs." };

type ProfileDraft = { name: string; bio: string };
type Submission = { id: string; caption: string; image?: ImageSource; kind?: "photo" | "video"; status: string };
type Section = "Posts" | "Submissions";
const submissionLabels = { pending: "Pending review", approved: "Approved", rejected: "Rejected" };

export default function ProfileScreen() {
  return liveSocial ? <LiveProfile /> : <PreviewProfile />;
}

function LiveProfile() {
  const { profile, authError, usernameReady } = useSocialSession();
  const { isSignedIn } = usePreviewAccount();
  const requireAccount = useRequireSocialAccount();
  if (profile) return <LiveProfileContent key={profile.id} profile={profile} />;
  return (
    <Page paper>
      <View className="gap-3 px-[22px]">
        <PageHeading title="My profile" />
        {!authError && !usernameReady && isSignedIn ? (
          <Text className="text-slate">Loading profile…</Text>
        ) : (
          <Pressable accessibilityRole="button" className="min-h-[44px] justify-center"
            onPress={() => authError ? router.push("/settings") : requireAccount({ from: "profile" })}>
            <Text className="font-bold text-cobalt">{authError ? "Open settings" : isSignedIn ? "Choose a username" : "Sign in"}</Text>
          </Pressable>
        )}
      </View>
    </Page>
  );
}

function LiveProfileContent({ profile }: { profile: NonNullable<ReturnType<typeof useSocialSession>["profile"]> }) {
  const posts = usePaginatedQuery(api.posts.discover, { scope: "profile", authorId: profile.id }, { initialNumItems: 18 });
  const submissions = usePaginatedQuery(api.posts.submissions, {}, { initialNumItems: 12 });
  const update = useMutation(api.profiles.update);
  const remove = useMutation(api.posts.remove);
  return <ProfileContent person={personView(profile)} profile={profile} posts={posts.results.map(postView)}
    submissions={submissions.results.map((entry) => ({ ...entry, status: submissionLabels[entry.status] }))}
    postCount={profile.postCount} followerCount={profile.followerCount} followingCount={profile.followingCount}
    loading={posts.status === "LoadingFirstPage"} submissionsLoading={submissions.status === "LoadingFirstPage"}
    morePosts={posts.status === "CanLoadMore" || posts.status === "LoadingMore" ?
      <LoadMore onPress={() => posts.loadMore(18)} loading={posts.status === "LoadingMore"} /> : undefined}
    moreSubmissions={submissions.status === "CanLoadMore" || submissions.status === "LoadingMore" ?
      <LoadMore onPress={() => submissions.loadMore(12)} loading={submissions.status === "LoadingMore"} /> : undefined}
    save={async (draft) => { await update(draft); }}
    onDelete={(id) => {
      const post = submissions.results.find((item) => item.id === id);
      if (!post) return;
      Alert.alert("Delete post?", "This permanently removes the media.", [
        { text: "Cancel", style: "cancel" },
        { text: "Delete", style: "destructive", onPress: () => {
          void remove({ id: post.id }).catch((error: unknown) =>
            Alert.alert("Couldn’t delete post", errorMessage(error, "Try again.")));
        } },
      ]);
    }} />;
}

function PreviewProfile() {
  const { username, submissions, deletedPosts } = usePreviewSocial();
  const [profile, setProfile] = useState(initialProfile);
  const posts = profilePosts.filter(({ id }) => !deletedPosts.includes(id));
  return <ProfileContent person={{ ...mara, handle: username ?? mara.handle }} profile={profile} posts={posts}
    submissions={submissions.map((entry) => ({ ...entry, status: "Pending review" }))}
    postCount={posts.length} followerCount={86} followingCount={41}
    save={async (draft) => setProfile(draft)} />;
}

function ProfileContent({ person, profile, posts, submissions, postCount, followerCount, followingCount, loading,
  submissionsLoading, morePosts, moreSubmissions, save, onDelete }: {
  person: Person; profile: ProfileDraft; posts: Post[]; submissions: Submission[];
  postCount: number; followerCount: number; followingCount: number; loading?: boolean; submissionsLoading?: boolean;
  morePosts?: React.ReactNode; moreSubmissions?: React.ReactNode;
  save: (draft: ProfileDraft) => Promise<void>; onDelete?: (id: string) => void;
}) {
  const params = useLocalSearchParams<{ section?: string }>();
  const [draft, setDraft] = useState({ name: profile.name, bio: profile.bio });
  const [selectedSection, setSection] = useState<Section>("Posts");
  const section = params.section === "submissions" ? "Submissions" : selectedSection;
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const inFlight = useRef(false);
  const stats = [
    { label: "Posts", count: postCount },
    { label: "Followers", count: followerCount },
    { label: "Following", count: followingCount },
  ];

  async function saveProfile() {
    const name = draft.name.trim();
    if (!name || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    try {
      await save({ name, bio: draft.bio.trim() });
      setEditing(false);
    } catch (error) {
      Alert.alert("Couldn’t save profile", errorMessage(error, "Try again."));
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <Page paper>
      <View className="px-[22px]">
        <PageHeading title="My profile" />
        <View className="mt-[18px] flex-row items-center gap-[15px]">
          <Avatar person={person} size={77} />
          <View className="shrink">
            <Text className="text-[27px] font-extrabold leading-[33px] tracking-[-0.75px] text-ink">{profile.name}</Text>
            <Text className="mt-[2px] text-[15px] leading-[20px] text-slate">@{person.handle}</Text>
          </View>
        </View>
        <Text className="mt-[14px] text-[16px] leading-[22px] text-ink">{profile.bio}</Text>
        <View className="mt-[12px] min-h-[66px] flex-row items-center border-y border-[#E1E1DB] py-[10px]">
          {stats.map(({ label, count }, index) => (
            <View key={label} className={"flex-1 items-center px-1 " + (index > 0 ? "border-l border-[#E1E1DB]" : "")}>
              <Text className="text-[21px] font-extrabold leading-[26px] text-ink">{count}</Text>
              <Text className="mt-[2px] text-center text-[13px] font-semibold leading-[16px] text-slate">{label}</Text>
            </View>
          ))}
        </View>
        <View className="mt-[13px] flex-row gap-[8px]">
          <Pressable
            accessibilityRole="button"
            onPress={() => { setDraft({ name: profile.name, bio: profile.bio }); setEditing(true); }}
            className="min-h-[44px] flex-1 flex-row items-center justify-center gap-[8px] rounded-full bg-[#EDF0FF] px-2 active:opacity-70"
          >
            <Icon sf="pencil" md="edit" size={15} color={colors.cobalt} />
            <Text className="shrink text-[15px] font-bold text-[#2846C9]">Edit profile</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => router.push("/settings")} className="min-h-[44px] flex-1 flex-row items-center justify-center gap-[8px] rounded-full border border-[#E1E1DB] bg-white px-2 active:opacity-70">
            <Icon sf="gearshape" md="settings" size={16} />
            <Text className="shrink text-[15px] font-bold text-ink">Settings</Text>
          </Pressable>
        </View>
        <View className="mt-[16px] min-h-[42px] flex-row rounded-[11px] bg-[#EEEFEE] p-[3px]">
          {(["Posts", "Submissions"] as const).map((label) => {
            const active = section === label;
            return (
              <Pressable key={label} accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => { setSection(label); router.setParams({ section: undefined }); }}
                className={"min-h-[36px] flex-1 items-center justify-center rounded-[8px] px-2 " + (active ? "border border-[#E1E1DB] bg-white" : "")}
              >
                <Text className={"text-[14px] font-bold " + (active ? "text-ink" : "text-[#515A6B]")}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
        <View className="mt-[10.5px]">
          {section === "Posts" ? (
            <>{posts.length ? <PhotoGrid posts={posts} ratio={116 / 138} onSelect={({ id }) => {
              router.push({ pathname: "/explore/post/[id]", params: { id, from: "profile" } });
            }} /> : <Text className="py-4 text-center text-slate">{loading ? "Loading posts…" : "No posts yet."}</Text>}
              {morePosts}</>
          ) : (
            <>
              {submissions.length ? submissions.map(({ id, caption, image, kind, status }) => (
            <View key={id} className="flex-row items-center gap-3 border-b border-[#E9E9E6] py-3">
              {image ? <Image source={image} style={{ width: 48, height: 48, borderRadius: 8 }} /> : (
                <Icon sf={kind === "photo" ? "photo" : "film"} md={kind === "photo" ? "image" : "movie"} size={28} color={colors.slate} />
              )}
              <View className="flex-1">
                <Text className="text-[15px] font-bold text-ink">{caption || "Untitled submission"}</Text>
                <Text className="text-[13px] text-slate">{status}</Text>
              </View>
              {onDelete && <Pressable accessibilityRole="button" accessibilityLabel="Delete submission" hitSlop={8} onPress={() => onDelete(id)}>
                <Icon sf="trash" md="delete" color={colors.slate} />
              </Pressable>}
            </View>
          )) : <Text className="py-4 text-center text-[15px] text-slate">{submissionsLoading ? "Loading submissions…" : "No submissions yet."}</Text>}
              {moreSubmissions}
            </>
          )}
        </View>
      </View>
      {editing && (
        <Sheet title="Edit profile" onClose={() => setEditing(false)}>
          <ScrollView
            className="flex-1"
            contentContainerStyle={{ gap: 10, paddingHorizontal: 22, paddingTop: 14, paddingBottom: 16 }}
            automaticallyAdjustKeyboardInsets
            keyboardShouldPersistTaps="handled"
          >
            <Text className="font-semibold text-ink">Display name</Text>
            <TextInput accessibilityLabel="Display name" maxLength={60} value={draft.name}
              onChangeText={(name) => setDraft((current) => ({ ...current, name }))}
              className="min-h-[44px] rounded-xl bg-[#EEEFEE] px-3 text-[16px] text-ink"
            />
            <Text className="font-semibold text-ink">Bio</Text>
            <TextInput accessibilityLabel="Bio" maxLength={160} multiline value={draft.bio}
              onChangeText={(bio) => setDraft((current) => ({ ...current, bio }))}
              className="min-h-[78px] rounded-xl bg-[#EEEFEE] p-3 text-[16px] text-ink"
            />
            <Pressable accessibilityRole="button" disabled={!draft.name.trim() || saving} onPress={() => void saveProfile()} className="min-h-[44px] justify-center self-start px-2 disabled:opacity-40">
              <Text className="font-bold text-cobalt">Save changes</Text>
            </Pressable>
          </ScrollView>
        </Sheet>
      )}
    </Page>
  );
}
