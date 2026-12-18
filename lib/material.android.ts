import {
    getMaterialColors,
    type MaterialColors,
} from "@expo/ui/jetpack-compose";
import { useMemo } from "react";

import { useAppColorScheme, useThemeColors } from "./theme";

export function useMaterial(): MaterialColors | null {
  const { primary } = useThemeColors();
  const scheme = useAppColorScheme();
  return useMemo(
    () =>
      getMaterialColors({
        seedColor: primary,
        scheme: scheme === "dark" ? "dark" : "light",
      }),
    [primary, scheme],
  );
}
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
