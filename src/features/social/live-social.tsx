import { useAuth } from "@clerk/expo";
import { ConvexError } from "convex/values";
import { ConvexProvider, ConvexReactClient, useConvexAuth, useMutation, useQuery } from "convex/react";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import type { FunctionReturnType } from "convex/server";
import { router, type Href } from "expo-router";
import { createContext, type PropsWithChildren, useContext, useRef, useState } from "react";
import { Alert } from "react-native";

import { api } from "../../../convex/_generated/api";
import { clerkPublishableKey } from "@/features/auth/config";
import type { Person, Post } from "@/features/social/preview-data";
import { usePreviewAccount } from "@/features/social/preview-state";
import { usePreviewSocial } from "@/features/social/social-state";

const convexUrl = process.env.EXPO_PUBLIC_CONVEX_URL;
const client = convexUrl ? new ConvexReactClient(convexUrl, { unsavedChangesWarning: false }) : null;
export const liveSocial = client !== null;

type Profile = FunctionReturnType<typeof api.profiles.claim>;
type PublishedPost = NonNullable<FunctionReturnType<typeof api.posts.detail>>;

export type SocialIntent = {
  from?: "home" | "profile" | "explore";
  post?: string;
  handle?: string;
  source?: "profile" | "home";
  comments?: "1";
  intent?: "like" | "comment" | "follow" | "create";
};

export function returnDestination(params: SocialIntent): Href {
  if (params.post) {
    return {
      pathname: "/explore/post/[id]",
      params: { id: params.post, ...(params.source && { from: params.source }), ...(params.comments && { comments: "1" }) },
    };
  }
  if (params.handle) return { pathname: "/explore/user/[handle]", params: { handle: params.handle } };
  return params.from === "home" ? "/home" : params.from === "profile" ? "/profile" : "/explore";
}

export function finishOnboarding(params: SocialIntent) {
  if (params.intent === "create") router.replace("/create-post");
  else router.dismissTo(returnDestination(params));
}

type Session = {
  profile: Profile | null;
  username: string | null;
  usernameReady: boolean;
  authError: boolean;
  getToken?: () => Promise<string | null>;
};
const SessionContext = createContext<Session | null>(null);

function ClerkSocialSession({ children }: PropsWithChildren) {
  const { isLoaded, isSignedIn, getToken, sessionClaims } = useAuth();
  const auth = useConvexAuth();
  const profile = useQuery(api.profiles.me, auth.isAuthenticated ? {} : "skip");
  const authError = !!isSignedIn && !auth.isLoading && !auth.isAuthenticated;
  return (
    <SessionContext.Provider value={{
      profile: auth.isAuthenticated ? profile ?? null : null,
      username: auth.isAuthenticated ? profile?.username ?? null : null,
      usernameReady: isLoaded && (!isSignedIn || (auth.isAuthenticated && profile !== undefined)),
      authError,
      getToken: () => sessionClaims?.aud === "convex" ? getToken() : getToken({ template: "convex" }),
    }}>
      {children}
    </SessionContext.Provider>
  );
}

export function SocialBackend({ children }: PropsWithChildren) {
  if (!client) return children;
  if (!clerkPublishableKey) return <ConvexProvider client={client}>{children}</ConvexProvider>;
  return (
    <ConvexProviderWithClerk client={client} useAuth={useAuth}>
      <ClerkSocialSession>{children}</ClerkSocialSession>
    </ConvexProviderWithClerk>
  );
}

export function useSocialSession(): Session {
  const live = useContext(SessionContext);
  const preview = usePreviewSocial();
  return live ?? { profile: null, username: preview.username, usernameReady: preview.usernameReady, authError: false };
}

export function useRequireSocialAccount() {
  const { isSignedIn } = usePreviewAccount();
  const session = useSocialSession();
  return (params: SocialIntent) => {
    if (!isSignedIn) {
      router.push({ pathname: "/sign-in", params });
      return false;
    }
    if (session.authError) {
      Alert.alert("Couldn’t connect your account", "Try signing out and signing in again.");
      return false;
    }
    if (!session.usernameReady) return false;
    if (!session.username) {
      router.push({ pathname: "/choose-username", params });
      return false;
    }
    return true;
  };
}

export function errorMessage(error: unknown, fallback: string) {
  return error instanceof ConvexError && typeof error.data === "string" ? error.data : fallback;
}

export function personView(profile: Profile): Person {
  return { handle: profile.username, name: profile.name };
}

export function formatDate(timestamp: number) {
  return new Date(timestamp).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function postView(post: PublishedPost): Post {
  const duration = post.duration === undefined ? undefined : Math.ceil(post.duration);
  const cover = post.kind === "video" ? post.thumbnailUrl : post.url;
  return {
    id: post.id, author: personView(post.author), caption: post.caption,
    image: cover ? { uri: cover } : undefined,
    videoUri: post.kind === "video" ? post.url : undefined,
    duration: duration === undefined ? undefined : `${Math.floor(duration / 60)}:${String(duration % 60).padStart(2, "0")}`,
  };
}

export function useLikeAction() {
  const mutation = useMutation(api.posts.setLiked);
  const inFlight = useRef(new Set<string>());
  const [pending, setPending] = useState<ReadonlySet<string>>(new Set());
  async function setLiked(post: PublishedPost, liked: boolean) {
    if (inFlight.current.has(post.id)) return;
    inFlight.current.add(post.id);
    setPending(new Set(inFlight.current));
    try {
      await mutation({ postId: post.id, liked });
    } catch (error) {
      Alert.alert("Couldn’t update like", errorMessage(error, "Try again."));
    } finally {
      inFlight.current.delete(post.id);
      setPending(new Set(inFlight.current));
    }
  }
  return { setLiked, pending };
}
