import { Image } from "expo-image";
import { type AndroidSymbol, type SFSymbol, SymbolView } from "expo-symbols";
import { type PropsWithChildren, type ReactNode, useEffect } from "react";
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { SafeAreaView as ScreenSafeAreaView } from "react-native-screens/experimental";

import type { Person, Post } from "@/features/social/preview-data";

export const colors = {
  ink: "#191B22",
  slate: "#5E6472",
  cobalt: "#2846C9",
  blue: "#3355DB",
  paper: "#FAF9F6",
  white: "#FFFFFF",
};

export function Icon({ sf, md, size = 19, color = colors.ink }: {
  sf: SFSymbol;
  md: AndroidSymbol;
  size?: number;
  color?: string;
}) {
  return <SymbolView name={{ ios: sf, android: md, web: md }} size={size} tintColor={color} weight="medium" />;
}

export function Page({ children, paper = false, keyboard = false }: PropsWithChildren<{ paper?: boolean; keyboard?: boolean }>) {
  const { top } = useSafeAreaInsets();
  return (
    <ScreenSafeAreaView
      edges={{ bottom: true, left: true, right: true }}
      style={{ flex: 1, paddingTop: Math.floor(top), backgroundColor: paper ? colors.paper : colors.white }}
    >
      <ScrollView
        contentInsetAdjustmentBehavior="never"
        contentContainerStyle={styles.pageContent}
        keyboardShouldPersistTaps={keyboard ? "handled" : "never"}
        showsVerticalScrollIndicator={false}
      >
        {children}
      </ScrollView>
    </ScreenSafeAreaView>
  );
}

export function PageHeading({ title, action }: { title: string; action?: ReactNode }) {
  return (
    <View className="min-h-[44px] flex-row items-center justify-between gap-3">
      <Text accessibilityRole="header" className="shrink text-[36px] font-extrabold leading-[44px] tracking-[-1.8px] text-ink">
        {title}
      </Text>
      {action}
    </View>
  );
}

export function Avatar({ person, size }: { person: Person; size: number }) {
  if (!person.avatar) {
    return (
      <View className="items-center justify-center bg-[#EDF0FF]" style={{ width: size, height: size, borderRadius: size / 2 }}>
        <Text className="font-bold text-cobalt" style={{ fontSize: size * 0.37 }}>{person.name.slice(0, 1).toUpperCase()}</Text>
      </View>
    );
  }
  return <Image source={person.avatar} style={{ width: size, height: size, borderRadius: size / 2 }} contentFit="cover" />;
}

export function Duration({ value, top = false }: { value: string; top?: boolean }) {
  return (
    <View
      pointerEvents="none"
      className="absolute right-[8px] flex-row items-center gap-[4px] rounded-[5px] bg-[#151A22]/90 px-[7px] py-[3px]"
      style={top ? { top: 9 } : { bottom: 5, right: 4 }}
    >
      <Icon sf="play.fill" md="play_arrow" size={8} color="white" />
      <Text className="text-[11px] font-bold leading-[14px] text-white">{value}</Text>
    </View>
  );
}

export function PhotoGrid({ posts, ratio, onSelect }: {
  posts: Post[];
  ratio: number;
  onSelect: (post: Post) => void;
}) {
  const rows = Array.from({ length: Math.ceil(posts.length / 3) }, (_, i) => posts.slice(i * 3, i * 3 + 3));
  return (
    <View className="gap-[5px]">
      {rows.map((row) => (
        <View key={row[0].id} className="flex-row gap-[5px]">
          {row.map((post) => (
            <Pressable
              key={post.id}
              accessibilityRole="button"
              accessibilityLabel={post.duration ? `${post.caption || "Video"}, ${post.duration}` : post.caption || "Photo"}
              className="flex-1 overflow-hidden rounded-[8px] bg-[#EEEFEE] active:opacity-75"
              style={{ aspectRatio: ratio }}
              onPress={() => onSelect(post)}
            >
              {post.image ? <Image source={post.image} style={StyleSheet.absoluteFill} /> : (
                <View className="flex-1 items-center justify-center"><Icon sf="film" md="movie" color={colors.slate} /></View>
              )}
              {post.duration && <Duration value={post.duration} />}
            </Pressable>
          ))}
          {Array.from({ length: 3 - row.length }, (_, i) => <View key={i} className="flex-1" />)}
        </View>
      ))}
    </View>
  );
}

export function LoadMore({ onPress, loading = false }: { onPress: () => void; loading?: boolean }) {
  return (
    <Pressable accessibilityRole="button" disabled={loading} onPress={onPress}
      className="min-h-[44px] items-center justify-center px-3 active:opacity-70">
      <Text className="text-[15px] font-bold text-cobalt">{loading ? "Loading…" : "Load more"}</Text>
    </Pressable>
  );
}

export function Sheet({
  title,
  onClose,
  onDismiss,
  visible = true,
  children,
}: PropsWithChildren<{ title: string; onClose: () => void; onDismiss?: () => void; visible?: boolean }>) {
  const usesAndroidHandoff = Platform.OS === "android" && onDismiss !== undefined;

  useEffect(() => {
    if (!usesAndroidHandoff || visible || !onDismiss) return;
    // Android Modal has no dismissal event. Wait for the non-animated removal to commit.
    const frame = requestAnimationFrame(onDismiss);
    return () => cancelAnimationFrame(frame);
  }, [onDismiss, usesAndroidHandoff, visible]);

  return (
    <Modal
      visible={visible}
      animationType={usesAndroidHandoff ? "none" : "slide"}
      presentationStyle="pageSheet"
      onRequestClose={onClose}
      onDismiss={onDismiss}
    >
      <SafeAreaView className="flex-1 bg-paper">
        <View className="flex-row items-center justify-between gap-4 border-b border-[#E1E1DB] px-[22px] py-2">
          <Text accessibilityRole="header" className="shrink text-xl font-extrabold text-ink">{title}</Text>
          <Pressable accessibilityRole="button" onPress={onClose} className="min-h-[44px] justify-center px-2">
            <Text className="font-bold text-cobalt">Done</Text>
          </Pressable>
        </View>
        {children}
      </SafeAreaView>
    </Modal>
  );
}

const styles = StyleSheet.create({
  pageContent: { paddingBottom: 24, width: "100%", maxWidth: 560, alignSelf: "center" },
});
