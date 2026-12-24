// Workspace shell: every section's screen plus the dark navigation drawer from the web sidebar.
import { useQueryClient } from "@tanstack/react-query";
import { Image } from "expo-image";
import { Redirect, Stack, usePathname, useRouter } from "expo-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Animated,
  Easing,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { platformStackOptions } from "@/components/native/stackOptions";
import { LanguageButton } from "@/features/language";
import { NAV_ITEMS, type NavItem } from "@/features/nav";
import { DrawerContext, Icon, icons, Logo, RoleBadge } from "@/features/ui";
import { session, useSession } from "@/lib/session";
import { useThemeColors } from "@/lib/theme";
import { useOrg } from "@/lib/use-org";
import { cn } from "@/lib/utils";

const ROLE_LABEL_KEYS: Record<string, string> = {
  OWNER: "roles.owner",
  ADMIN: "roles.admin",
  EDITOR: "roles.editor",
  VIEWER: "roles.viewer",
};

const DESKTOP_SIDEBAR_BREAKPOINT = 960;
const DESKTOP_SIDEBAR_WIDTH = 272;

export default function OrgLayout() {
  const { t } = useTranslation();
  const { token, orgId } = useSession();
  const { me, meQuery, organization, role, canAdmin } = useOrg();
  const c = useThemeColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();

  const isDesktop = width >= DESKTOP_SIDEBAR_BREAKPOINT;
  const isTablet = width >= 640 && !isDesktop;

  const [open, setOpen] = useState(false);
  const [orgsOpen, setOrgsOpen] = useState(false);
  const progress = useRef(new Animated.Value(0)).current;
  const drawerWidth = isTablet
    ? Math.min(340, Math.round(width * 0.48))
    : Math.min(320, Math.max(240, width - 56));

  const formatRole = (value?: string | null) => {
    if (!value) return "";
    const normalized = value.trim().toUpperCase();
    const key = ROLE_LABEL_KEYS[normalized];
    if (key) return t(key, { defaultValue: value });
    return t(`roles.${normalized.toLowerCase()}`, { defaultValue: value });
  };

  useEffect(() => {
    if (isDesktop) {
      setOpen(false);
      progress.setValue(0);
      return;
    }
    Animated.timing(progress, {
      toValue: open ? 1 : 0,
      duration: open ? 240 : 180,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();
  }, [open, progress, isDesktop]);

  // Fall back to the first membership when the saved organization is no longer available.
  useEffect(() => {
    if (!me) return;
    if (!me.memberships.some((entry) => entry.organization.id === orgId)) {
      session.setOrgId(me.memberships[0]?.organization.id ?? null);
    }
  }, [me, orgId]);

  const items = useMemo(
    () => NAV_ITEMS.filter((item) => !item.adminOnly || canAdmin),
    [canAdmin],
  );
  const drawer = useMemo(() => ({ open: () => setOpen(true) }), []);

  if (!token) return <Redirect href="/" />;

  const go = (item: NavItem) => {
    setOpen(false);
    router.replace(item.href);
  };

  const signOut = () => {
    setOpen(false);
    session.clear();
    queryClient.clear();
  };

  const current = pathname.split("/").filter(Boolean)[0] ?? "overview";

  const renderSidebarContent = (showCloseButton: boolean) => (
    <>
      <View
        className="gap-item px-inset pb-item"
        style={{
          paddingTop: isDesktop ? Math.max(insets.top, 16) : insets.top + 12,
        }}
      >
        <View className="flex-row items-center justify-between">
          <Logo onDark size={28} />
          {showCloseButton ? (
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={t("Close")}
              onPress={() => setOpen(false)}
              className="min-h-[44px] min-w-[44px] items-center justify-center rounded-control active:bg-sidebar-accent"
            >
              <Icon icon={icons.close} size={20} color={c.sidebarForeground} />
            </Pressable>
          ) : null}
        </View>

        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t("Organizations")}: ${organization?.name ?? t("Organization")}`}
          accessibilityState={{ expanded: orgsOpen }}
          onPress={() => setOrgsOpen((value) => !value)}
          className="min-h-[52px] flex-row items-center gap-item rounded-control bg-sidebar-accent px-[12px] py-stack active:opacity-80"
        >
          <Icon icon={icons.building} size={18} color={c.primary} />
          <View className="flex-1">
            <Text
              numberOfLines={1}
              className="font-body-semibold text-[15px] leading-[20px] text-sidebar-foreground"
            >
              {organization?.name ??
                (meQuery.isLoading ? "…" : t("Organization"))}
            </Text>
            {role ? (
              <Text className="font-mono text-[11px] leading-[16px] text-sidebar-foreground/70">
                {formatRole(role)}
              </Text>
            ) : null}
          </View>
          <Icon
            icon={icons.chevronDown}
            size={16}
            color={c.sidebarForeground}
          />
        </Pressable>
        {orgsOpen
          ? (me?.memberships ?? []).map((entry) => (
              <Pressable
                key={entry.organization.id}
                accessibilityRole="button"
                accessibilityState={{
                  selected: entry.organization.id === orgId,
                }}
                onPress={() => {
                  session.setOrgId(entry.organization.id);
                  setOrgsOpen(false);
                }}
                className="min-h-[44px] flex-row items-center gap-item rounded-control px-[12px] active:bg-sidebar-accent"
              >
                <Text
                  numberOfLines={1}
                  className="flex-1 font-body text-[14px] leading-[20px] text-sidebar-foreground"
                >
                  {entry.organization.name}
                </Text>
                <RoleBadge role={entry.role} />
              </Pressable>
            ))
          : null}
      </View>

      <FlatList
        data={items}
        keyExtractor={(item) => item.segment}
        contentContainerStyle={{
          paddingHorizontal: 12,
          paddingBottom: 12,
          gap: 2,
        }}
        renderItem={({ item }) => {
          const active = current === item.segment;
          return (
            <Pressable
              accessibilityRole="link"
              accessibilityState={{ selected: active }}
              accessibilityLabel={t(item.label)}
              onPress={() => go(item)}
              className={cn(
                "min-h-[44px] flex-row items-center gap-item rounded-control px-[12px]",
                active ? "bg-sidebar-accent" : "active:bg-sidebar-accent",
              )}
            >
              <Icon
                icon={item.icon}
                size={18}
                color={active ? c.primary : c.sidebarForeground}
              />
              <Text
                numberOfLines={1}
                className={cn(
                  "flex-1 text-[15px] leading-[20px] text-sidebar-foreground",
                  active ? "font-body-semibold" : "font-body",
                )}
              >
                {t(item.label)}
              </Text>
            </Pressable>
          );
        }}
      />
      {/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */}
      <View
        className="gap-stack border-t-hairline border-sidebar-accent px-inset pt-item"
        style={{
          paddingBottom: isDesktop
            ? Math.max(insets.bottom, 12)
            : insets.bottom + 12,
        }}
      >
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={t("Profile & photo")}
          onPress={() => {
            setOpen(false);
            router.replace("/(org)/user");
          }}
          className="min-h-[52px] flex-row items-center gap-item rounded-control px-stack active:bg-sidebar-accent"
        >
          {me?.avatarUrl ? (
            <Image
              source={{ uri: me.avatarUrl }}
              accessibilityLabel={t("{{name}} avatar", { name: me.name })}
              style={{ width: 36, height: 36, borderRadius: 18 }}
              contentFit="cover"
            />
          ) : (
            <View className="h-[36px] w-[36px] items-center justify-center rounded-full bg-primary">
              <Text className="font-body-semibold text-[14px] text-primary-foreground">
                {(me?.name ?? me?.email ?? "?").slice(0, 1).toUpperCase()}
              </Text>
            </View>
          )}
          <View className="flex-1">
            <Text
              numberOfLines={1}
              className="font-body-semibold text-[14px] leading-[20px] text-sidebar-foreground"
            >
              {me?.name ?? t("Account")}
            </Text>
            <Text
              numberOfLines={1}
              className="font-body text-[12px] leading-[16px] text-sidebar-foreground/70"
            >
              {me?.email ?? ""}
            </Text>
          </View>
        </Pressable>
        <View className="flex-row items-center justify-between">
          <LanguageButton onDark />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t("Sign out")}
            onPress={signOut}
            className="min-h-[44px] flex-row items-center gap-stack rounded-control px-[12px] active:bg-sidebar-accent"
          >
            <Icon icon={icons.logout} size={18} color={c.sidebarForeground} />
            <Text className="font-body-medium text-[14px] leading-[20px] text-sidebar-foreground">
              {t("Sign out")}
            </Text>
          </Pressable>
        </View>
      </View>
    </>
  );

  return (
    <DrawerContext.Provider value={drawer}>
      <View className="flex-1 flex-row bg-background">
        {isDesktop ? (
          <View
            className="border-r-hairline border-sidebar-accent bg-sidebar"
            style={{
              width: DESKTOP_SIDEBAR_WIDTH + insets.left,
              paddingLeft: insets.left,
            }}
          >
            {renderSidebarContent(false)}
          </View>
        ) : null}

        <View style={{ flex: 1 }}>
          <Stack
            screenOptions={{
              headerShown: false,
              ...platformStackOptions,
              animation: isDesktop ? "fade" : platformStackOptions.animation,
              contentStyle: { backgroundColor: c.background },
            }}
          />
        </View>

        {!isDesktop ? (
          <>
            <Animated.View
              pointerEvents={open ? "auto" : "none"}
              style={[StyleSheet.absoluteFill, { opacity: progress }]}
              accessibilityElementsHidden={!open}
              importantForAccessibility={open ? "yes" : "no-hide-descendants"}
            >
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={t("Close")}
                onPress={() => setOpen(false)}
                style={StyleSheet.absoluteFill}
                className="bg-black/50"
              />
            </Animated.View>

            <Animated.View
              pointerEvents={open ? "auto" : "none"}
              accessibilityViewIsModal={open}
              accessibilityElementsHidden={!open}
              importantForAccessibility={open ? "yes" : "no-hide-descendants"}
              className="bg-sidebar"
              style={{
                position: "absolute",
                top: 0,
                bottom: 0,
                left: 0,
                width: drawerWidth + insets.left,
                paddingLeft: insets.left,
                transform: [
                  {
                    translateX: progress.interpolate({
                      inputRange: [0, 1],
                      outputRange: [-(drawerWidth + insets.left), 0],
                    }),
                  },
                ],
              }}
            >
              {renderSidebarContent(true)}
            </Animated.View>
          </>
        ) : null}
      </View>
    </DrawerContext.Provider>
  );
}
