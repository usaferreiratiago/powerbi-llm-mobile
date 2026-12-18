import { Stack } from "expo-router";

import type { HeaderActionsProps } from "./types";

/** The screen's header buttons, in the native toolbar on the trailing edge. */
export function HeaderActions({ actions, tint }: HeaderActionsProps) {
  return (
    <Stack.Toolbar placement="right">
      {actions.map((action) =>
        action.menu ? (
          <Stack.Toolbar.Menu
            key={action.label}
            icon={action.icon}
            accessibilityLabel={action.label}
            tintColor={tint}
          >
            {action.menu.map((item) => (
              <Stack.Toolbar.MenuAction
                key={item.label}
                icon={item.icon}
                destructive={item.destructive}
                onPress={item.onPress}
              >
                {item.label}
              </Stack.Toolbar.MenuAction>
            ))}
          </Stack.Toolbar.Menu>
        ) : (
          <Stack.Toolbar.Button
            key={action.label}
            icon={action.icon}
            accessibilityLabel={action.label}
            tintColor={tint}
            onPress={action.onPress}
          />
        ),
      )}
    </Stack.Toolbar>
  );
}
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
