// Gesture handler must load before navigation modules (Expo Router requirement).
import {
  Inter_400Regular,
  Inter_500Medium,
  Inter_600SemiBold,
} from "@expo-google-fonts/inter";
import { JetBrainsMono_400Regular } from "@expo-google-fonts/jetbrains-mono";
import {
  SpaceGrotesk_600SemiBold,
  SpaceGrotesk_700Bold,
} from "@expo-google-fonts/space-grotesk";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import Constants from "expo-constants";
import { useFonts } from "expo-font";
import { Stack, ThemeProvider } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { colorScheme } from "nativewind";
import { useEffect, useLayoutEffect, useState } from "react";
import { Platform } from "react-native";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { SafeAreaProvider } from "react-native-safe-area-context";
import "../global.css";

import i18n, { initializeI18n } from "@/src/i18n";
import { LovablePreviewErrorReporter } from "../components/lovable-preview-error-reporter";
import {
  isEmbeddedWeb,
  LovablePreviewSafeArea,
} from "../components/lovable-preview-safe-area";
import { LovablePreviewTextSelection } from "../components/lovable-preview-text-selection";
import { LovableSimulatorGuard } from "../components/lovable-simulator-guard";
import { platformStackOptions } from "../components/native/stackOptions";
import { OSBridge } from "../components/os/OSBridge";
import { ExpandHost } from "../components/ui/ExpandCard";
import { ToastHost } from "../components/ui/Toast";
import { ConfirmHost } from "../features/ui";
import { ReduceMotionSync, useEntranceReady } from "../lib/motion";
import { session, useSession } from "../lib/session";
import { navigationThemes, useAppColorScheme } from "../lib/theme";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 30_000, refetchOnWindowFocus: false },
  },
});

// Only Quick view has a document; the phone's type check has no DOM types.
declare const document: {
  documentElement: {
    classList: { toggle(token: string, force?: boolean): void };
  };
};

const userInterfaceStyle = Constants.expoConfig?.userInterfaceStyle ?? "light";

// A screen opened directly by a reload gets the home screen under it, so back works.
// Resolved from existing routes: an anchor naming a missing route throws on launch.
const homeRoutes =
  __DEV__ && isEmbeddedWeb
    ? require.context(
        "./",
        true,
        /^\.\/(?:(?:\([^/]+\)\/)?index|\([^/]+\)\/_layout)\.[jt]sx?$/,
      )
    : null;

/** Returns the route name of the app's home screen, or undefined when there is no single one. */
function findHomeRoute(routeFiles: string[]): string | undefined {
  const groups = routeFiles
    .filter((file) => /\/index\.[jt]sx?$/.test(file))
    .map((file) => /^\.\/(\([^/]+\))\//.exec(file)?.[1]);
  if (groups.includes(undefined)) return "index";
  if (groups.length !== 1) return undefined;
  // A group without its own _layout names its home route "(group)/index".
  const group = groups[0];
  // Expo Router splits an array group such as "(home,search)" into routes named per member.
  if (group?.includes(",")) return undefined;
  return routeFiles.some((file) => file.startsWith(`./${group}/_layout.`))
    ? group
    : `${group}/index`;
}

export const unstable_settings = {
  get anchor() {
    return homeRoutes ? findHomeRoute(homeRoutes.keys()) : undefined;
  },
};

export default function RootLayout() {
  const scheme = useAppColorScheme();
  const entranceReady = useEntranceReady();
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_500Medium,
    Inter_600SemiBold,
    SpaceGrotesk_600SemiBold,
    SpaceGrotesk_700Bold,
    JetBrainsMono_400Regular,
  });
  const { ready: sessionReady } = useSession();
  const [languageReady, setLanguageReady] = useState(false);

  useEffect(() => {
    let mounted = true;

    void session.load();

    initializeI18n()
      .then(() => {
        console.log("🌐 Language initialized:", i18n.language);

        if (mounted) {
          setLanguageReady(true);
        }
      })
      .catch((error) => {
        console.error("❌ i18n initialization failed:", error);

        if (mounted) {
          setLanguageReady(true);
        }
      });

    return () => {
      mounted = false;
    };
  }, []);

  useLayoutEffect(() => {
    // Native applies app.json's userInterfaceStyle itself; on web nothing reads it, so seed NativeWind's store.
    if (Platform.OS !== "web") return;
    colorScheme.set(
      userInterfaceStyle === "automatic" ? "system" : userInterfaceStyle,
    );
  }, []);

  useLayoutEffect(() => {
    // NativeWind's web store follows the OS while unpinned but only toggles <html>'s `dark` class from set().
    if (Platform.OS !== "web") return;
    document.documentElement.classList.toggle("dark", scheme === "dark");
  }, [scheme]);

  // A few milliseconds on Android and web, while storage answers which screens have had their entrance.
  if (
    !entranceReady ||
    !(fontsLoaded || fontError) ||
    !sessionReady ||
    !languageReady
  )
    return null;

  return (
    // Native gesture components need this root, and Expo Router does not provide it.
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <LovablePreviewErrorReporter>
          <LovablePreviewSafeArea>
            <LovableSimulatorGuard>
              <QueryClientProvider client={queryClient}>
                <ThemeProvider value={navigationThemes[scheme]}>
                  <LovablePreviewTextSelection />
                  <ReduceMotionSync />
                  <OSBridge />
                  <StatusBar style="auto" />
                  <ExpandHost>
                    <Stack
                      screenOptions={{
                        headerShown: false,
                        ...platformStackOptions,
                      }}
                    />
                  </ExpandHost>
                  <ToastHost />
                  <ConfirmHost />
                </ThemeProvider>
              </QueryClientProvider>
            </LovableSimulatorGuard>
          </LovablePreviewSafeArea>
        </LovablePreviewErrorReporter>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
