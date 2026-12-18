import { Host } from "@expo/ui";
import type { ComponentProps } from "react";

import { useAppColorScheme, useThemeColors } from "@/lib/theme";

type NativeHostProps = ComponentProps<typeof Host>;

/** Expo UI's Host tinted with the app's primary color (SwiftUI tint, Material palette, web stand-ins). */
export function NativeHost({
  seedColor,
  colorScheme,
  ...props
}: NativeHostProps) {
  const colors = useThemeColors();
  const scheme = useAppColorScheme();
  return (
    <Host
      seedColor={seedColor ?? colors.primary}
      colorScheme={colorScheme ?? scheme}
      {...props}
    />
  );
}

/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
