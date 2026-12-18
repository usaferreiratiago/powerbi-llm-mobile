import { View } from "react-native";

import { Text } from "./text";

interface HeadingProps {
  title: string;
  subtitle?: string;
}

export function Heading({ title, subtitle }: HeadingProps) {
  return (
    <View className="mb-6 gap-2">
      <Text variant="h2" className="text-left">
        {title}
      </Text>

      {subtitle ? <Text variant="muted">{subtitle}</Text> : null}
    </View>
  );
}
