import { Button, Menu } from "@expo/ui/swift-ui";

import { NativeHost } from "./NativeHost";
import type { MenuButtonProps } from "./types";

export function MenuButton({ label, systemImage, actions }: MenuButtonProps) {
  return (
    <NativeHost matchContents>
      <Menu label={label} systemImage={systemImage}>
        {actions.map((a) => (
          <Button
            key={a.label}
            label={a.label}
            role={a.destructive ? "destructive" : "default"}
            onPress={a.onPress}
          />
        ))}
      </Menu>
    </NativeHost>
  );
}

/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
