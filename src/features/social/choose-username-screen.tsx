import { useLocalSearchParams } from "expo-router";
import { useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { ScrollView, Text, TextInput, View } from "react-native";

import { api } from "../../../convex/_generated/api";
import { usernamePattern } from "../../../shared/social";
import { errorMessage, finishOnboarding, liveSocial, returnDestination, type SocialIntent, useSocialSession } from "@/features/social/live-social";
import { usePreviewAccount } from "@/features/social/preview-state";
import { BackLink, BlueButton, DetailFrame } from "@/features/social/detail-ui";
import { people } from "@/features/social/preview-data";
import { usePreviewSocial } from "@/features/social/social-state";
import { Icon } from "@/features/social/ui";

export default function ChooseUsernameScreen() {
  const params = useLocalSearchParams<SocialIntent & { sample?: string }>();
  const { username } = useSocialSession();
  const { username: savedLocally } = usePreviewSocial();
  const [input, setDraft] = useState<string>();
  const draft = input ?? username ?? savedLocally ?? (params.sample === "1" && !liveSocial ? "marachen" : "");
  const handle = draft.trim().toLowerCase();
  const props = { params, draft, setDraft, handle };
  return liveSocial ? <LiveUsername {...props} /> : <PreviewUsername {...props} />;
}

type UsernameProps = {
  params: SocialIntent;
  draft: string;
  setDraft: (value: string) => void;
  handle: string;
};

function LiveUsername(props: UsernameProps) {
  const { isSignedIn } = usePreviewAccount();
  const session = useSocialSession();
  const valid = usernamePattern.test(props.handle);
  const available = useQuery(api.profiles.availability, valid ? { username: props.handle } : "skip");
  const claim = useMutation(api.profiles.claim);
  const canSave = isSignedIn && session.usernameReady;
  return <UsernameForm {...props} availability={available} canSave={canSave}
    accountMessage={session.authError ? "Couldn’t connect your account." : !isSignedIn ? "Sign in to choose a username." : undefined}
    save={async () => { await claim({ username: props.handle }); }} />;
}

function PreviewUsername(props: UsernameProps) {
  const { saveUsername } = usePreviewSocial();
  return <UsernameForm {...props} canSave availability={!people.some((person) => person.handle !== "marachen" && person.handle === props.handle)}
    save={() => saveUsername(props.handle)} />;
}

function UsernameForm({ params, draft, setDraft, handle, availability, canSave, accountMessage, save }: UsernameProps & {
  availability?: boolean; canSave: boolean; accountMessage?: string; save: () => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const inFlight = useRef(false);
  const valid = usernamePattern.test(handle);
  const available = valid && availability === true;
  const returnTo = returnDestination(params);

  async function continueWithUsername() {
    if (!available || !canSave || inFlight.current) return;
    inFlight.current = true;
    setSaving(true);
    setError("");
    try {
      await save();
      finishOnboarding(params);
    } catch (failure) {
      setError(errorMessage(failure, "Couldn’t save your username. Try again."));
    } finally {
      inFlight.current = false;
      setSaving(false);
    }
  }

  return (
    <DetailFrame>
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets
        contentContainerStyle={{ width: "100%", maxWidth: 520, alignSelf: "center", paddingHorizontal: 22, paddingBottom: 24 }}
      >
        <View className="-ml-[4px]"><BackLink fallback={returnTo} /></View>
        <View className="mt-[40px] h-[56px] w-[56px] items-center justify-center rounded-[14px] bg-[#3455DB]">
          <Icon sf="viewfinder" md="center_focus_strong" size={30} color="white" />
          <View className="absolute h-[11px] w-[11px] rounded-full border-[2px] border-white" />
        </View>
        <Text accessibilityRole="header" className="mt-[20px] text-[45px] font-extrabold leading-[46px] tracking-[-2px] text-ink">
          {"Choose your\nusername"}
        </Text>
        <Text className="mb-[5px] mt-[25px] text-[15px] font-bold text-ink">Username</Text>
        <View className="min-h-[54px] flex-row items-center gap-[8px] rounded-[12px] border border-[#8294FF] px-[13px]">
          <Text className="text-[16px] text-slate">@</Text>
          <TextInput accessibilityLabel="Username" value={draft} onChangeText={(value) => { setDraft(value); setError(""); }} editable={!saving} autoCorrect={false}
            autoCapitalize="none" maxLength={24} returnKeyType="go" onSubmitEditing={() => void continueWithUsername()}
            className="min-h-[50px] flex-1 text-[16px] text-ink"
          />
        </View>
        {handle !== "" && (
          <View className="mt-[10px] flex-row items-center gap-[7px]">
            {available && <Icon sf="checkmark" md="check" size={16} color="#176347" />}
            <Text accessibilityLiveRegion="polite" className={"text-[14px] font-bold " + (available ? "text-[#176347]" : "text-[#9D2938]")}>
              {available ? "@" + handle + " is available" : !valid ? "Use 3–24 letters, numbers, or underscores." : availability === undefined ? "Checking availability…" : "That username is taken."}
            </Text>
          </View>
        )}
        <Text className="mb-[21px] mt-[15px] text-[14px] leading-[20px] text-slate">
          Your username is permanent. Uppercase and lowercase letters count as the same username.
        </Text>
        <BlueButton label={saving ? "Saving…" : "Continue"} disabled={!available || !canSave || saving} onPress={() => void continueWithUsername()} />
        {(error || accountMessage) && <Text accessibilityRole="alert" className="mt-2 text-[#9D2938]">{error || accountMessage}</Text>}
      </ScrollView>
    </DetailFrame>
  );
}
