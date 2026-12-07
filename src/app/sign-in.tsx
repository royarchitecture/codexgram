import { useLocalSearchParams } from "expo-router";

import { clerkPublishableKey } from "@/features/auth/config";
import { ClerkSignInScreen, SignInScreen } from "@/features/auth/sign-in-screen";
import type { SocialIntent } from "@/features/social/live-social";

export default function SignIn() {
  const params = useLocalSearchParams<SocialIntent>();
  return clerkPublishableKey ? <ClerkSignInScreen destination={params} /> : <SignInScreen destination={params} />;
}
