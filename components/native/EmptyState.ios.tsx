import { Button, ContentUnavailableView } from "@expo/ui/swift-ui";
import { buttonStyle, controlSize } from "@expo/ui/swift-ui/modifiers";
import type { SFSymbol } from "sf-symbols-typescript";

import { NativeHost } from "./NativeHost";
import type { EmptyStateProps } from "./types";

/** The system empty state, centred in the space it is given (flex: 1 by default). */
export function EmptyState({
  title,
  systemImage,
  description,
  action,
}: EmptyStateProps) {
  return (
    <NativeHost style={{ flex: 1 }}>
      <ContentUnavailableView
        title={title}
        systemImage={systemImage as SFSymbol | undefined}
        description={description}
        actions={
          action ? (
            <Button
              label={action.label}
              onPress={action.onPress}
              modifiers={[
                buttonStyle("borderedProminent"),
                controlSize("large"),
              ]}
            />
          ) : undefined
        }
      />
    </NativeHost>
  );
}
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
