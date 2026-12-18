import { Switch, Text, View } from "react-native";

import { useThemeColors } from "@/lib/theme";

import type { ToggleProps } from "./types";

export function Toggle({
  label,
  detail,
  value,
  onChange,
  disabled,
  tint,
}: ToggleProps) {
  const c = useThemeColors();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 44,
      }}
    >
      <View style={{ flex: 1 }}>
        <Text style={{ fontSize: 17, color: c.foreground }}>{label}</Text>
        {detail ? (
          <Text style={{ fontSize: 15, color: c.mutedForeground }}>
            {detail}
          </Text>
        ) : null}
      </View>
      <Switch
        accessibilityLabel={label}
        value={value}
        onValueChange={onChange}
        disabled={disabled}
        trackColor={{ true: tint ?? c.primary }}
      />
    </View>
  );
}
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
