/**
 * Android and web: the same API as index.ios.ts with no system controller. `useVirtualController` reports
 * `available: false` and `readPad` returns [], so the game draws its own touch controls.
 */
import type { ComponentType } from "react";
import type { ViewProps } from "react-native";

import type {
    Availability,
    ButtonEvent,
    ButtonName,
    ControllerInfo,
    PadElement,
    PadSource,
    StickEvent,
} from "./types";

export { BUTTONS, PAD } from "./types";
export type {
    Availability,
    ButtonEvent,
    ButtonName,
    ControllerInfo,
    PadElement,
    PadSource,
    StickEvent,
    StickName
} from "./types";

export function getPadId(): number {
  return 0;
}

export function readPad(_padId: number): number[] {
  "worklet";
  return [];
}

export function padSource(_snapshot: number[]): PadSource {
  "worklet";
  return "none";
}

const none = { remove() {} };

export const GameController = {
  isLinked: false,
  getAvailability: (): Availability => ({
    virtual: false,
    touch: false,
    physicalConnected: false,
  }),
  getActiveSource: (): PadSource => "none",
  describeControllers: (): ControllerInfo[] => [],
  setPhysicalTakesOver: (_on: boolean): Promise<void> | undefined => undefined,
  now: () => performance.now() / 1000,
  onStick: (
    _listener: (event: StickEvent) => void,
  ): { remove(): void } | undefined => none,
  onButton: (
    _listener: (event: ButtonEvent) => void,
  ): { remove(): void } | undefined => none,
  onControllerChange: (
    _listener: (event: { source: PadSource }) => void,
  ): { remove(): void } | undefined => none,
};

export function useVirtualController(
  _elements: PadElement[],
  _options: { enabled?: boolean; hapticButtons?: ButtonName[] } = {},
): { available: boolean; source: PadSource; error: string | null } {
  return { available: false, source: "none", error: null };
}

type TouchControlsProps = ViewProps & {
  elements: PadElement[];
  hapticButtons?: ButtonName[];
};

export const TouchControls: ComponentType<TouchControlsProps> | null = null;

/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
