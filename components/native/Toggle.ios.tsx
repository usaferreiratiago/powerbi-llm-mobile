import { Toggle as NativeToggle, Text, VStack } from "@expo/ui/swift-ui";
import {
    disabled as disabledModifier,
    font,
    foregroundStyle,
    tint as tintModifier,
} from "@expo/ui/swift-ui/modifiers";

import { useThemeColors } from "@/lib/theme";

import { NativeHost } from "./NativeHost";
import type { ToggleProps } from "./types";

/** The system switch with its label (and detail line) as one VoiceOver element. */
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
    <NativeHost matchContents={{ vertical: true }} style={{ width: "100%" }}>
      <NativeToggle
        isOn={value}
        onIsOnChange={onChange}
        modifiers={[
          tintModifier(tint ?? c.primary),
          ...(disabled ? [disabledModifier()] : []),
        ]}
      >
        <VStack alignment="leading" spacing={2}>
          <Text modifiers={[font({ size: 17 }), foregroundStyle(c.foreground)]}>
            {label}
          </Text>
          {detail ? (
            <Text
              modifiers={[
                font({ size: 15 }),
                foregroundStyle(c.mutedForeground),
              ]}
            >
              {detail}
            </Text>
          ) : null}
        </VStack>
      </NativeToggle>
    </NativeHost>
  );
}
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
