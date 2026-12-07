import { Image, type ImageSource } from "expo-image";
import { randomUUID } from "expo-crypto";
import * as ImagePicker from "expo-image-picker";
import { router, useLocalSearchParams } from "expo-router";
import { VideoView, useVideoPlayer } from "expo-video";
import { useEffect, useRef, useState } from "react";
import { Pressable, ScrollView, Text, TextInput, View } from "react-native";

import { maxCaptionLength, maxVideoDuration } from "../../../shared/social";
import { liveSocial, useRequireSocialAccount, useSocialSession } from "@/features/social/live-social";
import { uploadPost, validateMedia } from "@/features/social/upload-post";
import { BlueButton, DetailFrame, DetailHeader } from "@/features/social/detail-ui";
import { pears } from "@/features/social/preview-data";
import { usePreviewSocial } from "@/features/social/social-state";
import { colors, Icon } from "@/features/social/ui";

type Media = { image?: ImageSource; videoUri?: string; asset?: ImagePicker.ImagePickerAsset; id: string };

function VideoPreview({ uri }: { uri: string }) {
  const player = useVideoPlayer(uri);
  return <VideoView player={player} style={{ width: "100%", height: "100%" }} contentFit="cover" />;
}

export default function CreatePostScreen() {
  const { sample } = useLocalSearchParams<{ sample?: string }>();
  const { submit } = usePreviewSocial();
  const { getToken } = useSocialSession();
  const requireAccount = useRequireSocialAccount();
  const showSample = sample === "1" && !liveSocial;
  const [caption, setCaption] = useState(showSample ? "Pears in afternoon light." : "");
  const [media, setMedia] = useState<Media | null>(showSample ? { image: pears, id: "sample" } : null);
  const [error, setError] = useState("");
  const [picking, setPicking] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const activeUpload = useRef<AbortController | null>(null);

  useEffect(() => () => activeUpload.current?.abort(), []);

  async function chooseMedia() {
    if (picking || activeUpload.current) return;
    setPicking(true);
    setError("");
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images", "videos"],
        videoMaxDuration: maxVideoDuration,
        videoExportPreset: ImagePicker.VideoExportPreset.Passthrough,
      });
      if (result.canceled) return;
      const asset = result.assets[0];
      try {
        validateMedia(asset);
      } catch {
        setError("Choose a readable photo up to 10 MB, or a video up to 30 seconds and 25 MB.");
        return;
      }
      setMedia({
        id: randomUUID(), asset,
        ...(asset.type === "video" ? { videoUri: asset.uri } : { image: { uri: asset.uri } }),
      });
    } catch {
      setError("Couldn’t open the photo library. Try again.");
    } finally {
      setPicking(false);
    }
  }

  async function submitPost() {
    if (!media || activeUpload.current) return;
    if (!liveSocial) {
      submit({ image: media.image, videoUri: media.videoUri, caption: caption.trim() });
      router.dismissTo({ pathname: "/profile", params: { section: "submissions" } });
      return;
    }
    if (!media.asset || !requireAccount({ from: "home", intent: "create" })) return;
    const controller = new AbortController();
    activeUpload.current = controller;
    setError("");
    setProgress(0);
    try {
      const token = await getToken?.();
      if (!token) throw new Error("Couldn’t verify your account. Try again.");
      await uploadPost({
        asset: media.asset, caption: caption.trim(), id: media.id, token, signal: controller.signal,
        progress: (value) => { if (!controller.signal.aborted) setProgress(value); },
      });
      if (!controller.signal.aborted) router.dismissTo({ pathname: "/profile", params: { section: "submissions" } });
    } catch (failure) {
      if (!controller.signal.aborted) setError(failure instanceof Error ? failure.message : "Couldn’t submit the post. Try again.");
    } finally {
      activeUpload.current = null;
      if (!controller.signal.aborted) setProgress(null);
    }
  }

  return (
    <DetailFrame>
      <DetailHeader title="Create a post" backLabel="Cancel" fallback="/home" />
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ width: "100%", maxWidth: 520, alignSelf: "center", paddingHorizontal: 22, paddingTop: 16, paddingBottom: 20 }}
      >
        <Pressable accessibilityRole="button" disabled={picking || progress !== null} onPress={() => void chooseMedia()}
          className="min-h-[48px] flex-row items-center justify-center gap-[10px] rounded-full bg-[#EDF0FF] px-3 active:opacity-70"
        >
          <Icon sf="photo.on.rectangle" md="image" size={17} color={colors.cobalt} />
          <Text className="text-[15px] font-bold text-cobalt">Choose from Photo Library</Text>
        </Pressable>
        <Text className="mb-[12px] mt-[10px] text-[13px] leading-[19px] text-slate">
          1 photo up to 10 MB, or 1 video up to 30 seconds and 25 MB.
        </Text>
        {error !== "" && <Text accessibilityRole="alert" className="mb-3 text-[#9D2938]">{error}</Text>}
        {media && (
          <View className="mb-[12px] overflow-hidden rounded-[16px]" style={{ width: "100%", aspectRatio: 358 / 334 }}>
            {media.videoUri ? <VideoPreview uri={media.videoUri} /> : (
              <Image source={media.image} style={{ width: "100%", height: "100%" }} />
            )}
          </View>
        )}
        <Text className="mb-[5px] text-[15px] font-bold text-ink">
          Caption <Text className="text-[13px] font-medium text-slate">(optional)</Text>
        </Text>
        <TextInput accessibilityLabel="Caption" value={caption} onChangeText={setCaption} multiline maxLength={maxCaptionLength} editable={progress === null}
          textAlignVertical="top" className="mb-[13px] min-h-[80px] rounded-[12px] border border-[#DFE2E7] p-[13px] text-[16px] text-ink"
        />
        <BlueButton label={progress === null ? "Submit for review" : progress >= 1 ? "Submitting…" : `Uploading ${Math.round(progress * 100)}%`}
          disabled={!media || picking || progress !== null} onPress={() => void submitPost()} />
        <Text className="mt-[12px] text-center text-[13px] text-slate">Your post appears after it’s approved.</Text>
      </ScrollView>
    </DetailFrame>
  );
}
