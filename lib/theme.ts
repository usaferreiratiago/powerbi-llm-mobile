import { DarkTheme, DefaultTheme, type Theme } from "expo-router";
import { colorScheme, useColorScheme } from "nativewind";
import {
    type ColorValue,
    DynamicColorIOS,
    Platform,
    StyleSheet,
} from "react-native";

export { innerRadius, radius } from "./radius";

// Spacing steps in pt; the same names as the Tailwind spacing tokens.
export const space = {
  inline: 4,
  stack: 8,
  item: 12,
  inset: 16,
  margin: 20,
  group: 32,
  pause: 48,
  hero: 96,
} as const;

// One device pixel: the width of every separator line (`border-hairline`, `h-hairline` in classes).
export const hairline = StyleSheet.hairlineWidth;

// Ledger: one trusted definition for every number — warm paper, amber accent, dark ink navigation.
// Hex mirror of the RGB channels in global.css — change a token in both places.
export const palette = {
  light: {
    background: "#fcfaf6",
    foreground: "#1d140d",
    card: "#ffffff",
    cardForeground: "#1d140d",
    primary: "#f0b21b",
    primaryForeground: "#201308",
    secondary: "#f2eee6",
    secondaryForeground: "#1d140d",
    muted: "#f3f0e9",
    mutedForeground: "#5e534a",
    destructive: "#c81c20",
    destructiveForeground: "#ffffff",
    border: "#e2ded5",
    input: "#f3f0e9",
    accent: "#f8eace",
    success: "#157a48",
    successForeground: "#ffffff",
    sidebar: "#1f160f",
    sidebarForeground: "#e1ded7",
    sidebarAccent: "#30271f",
  },
  dark: {
    background: "#140e09",
    foreground: "#f7f3ec",
    card: "#221912",
    cardForeground: "#f7f3ec",
    primary: "#f0b21b",
    primaryForeground: "#201308",
    secondary: "#30271f",
    secondaryForeground: "#f7f3ec",
    muted: "#30271f",
    mutedForeground: "#b2ada3",
    destructive: "#ff655a",
    destructiveForeground: "#201308",
    border: "#362c24",
    input: "#30271f",
    accent: "#4a3814",
    success: "#4ebe7d",
    successForeground: "#0d1f14",
    sidebar: "#1f160f",
    sidebarForeground: "#e1ded7",
    sidebarAccent: "#30271f",
  },
} as const;

export type ColorScheme = keyof typeof palette;
export type ThemeColors = (typeof palette)[ColorScheme];

// NativeWind's store is what `dark:` utilities read, so hook colors and utilities cannot disagree.
export function useAppColorScheme(): ColorScheme {
  return useColorScheme().colorScheme === "dark" ? "dark" : "light";
}

export function useThemeColors(): ThemeColors {
  return palette[useAppColorScheme()];
}

/**
 * A color with a light and a dark value, for style props on every platform (`DynamicColorIOS` throws on Android).
 *
 * iOS swaps it natively when the appearance changes. Android and web return the value for the scheme at the time
 * of the call, so call it while rendering a component that re-renders on a scheme change (one using `useThemeColors`).
 */
export function dynamicColor(light: string, dark: string): ColorValue {
  if (Platform.OS === "ios") return DynamicColorIOS({ light, dark });
  return colorScheme.get() === "dark" ? dark : light;
}

function navigationTheme(scheme: ColorScheme, base: Theme): Theme {
  const colors = palette[scheme];
  return {
    ...base,
    colors: {
      primary: colors.primary,
      background: colors.background,
      card: colors.card,
      text: colors.foreground,
      border: colors.border,
      notification: colors.destructive,
    },
  };
}

export const navigationThemes: Record<ColorScheme, Theme> = {
  light: navigationTheme("light", DefaultTheme),
  dark: navigationTheme("dark", DarkTheme),
};
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
