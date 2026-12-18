import type { NativeTabsProps } from "expo-router/native-tabs";

/** Spread first into every `<NativeTabs>`; iOS and web keep the system tab bar, so this is empty here. */
export function usePlatformTabsOptions(): Partial<NativeTabsProps> {
  return {};
}
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
