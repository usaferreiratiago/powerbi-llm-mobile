import type { SFSymbol } from "sf-symbols-typescript";

/** A Home Screen quick action (up to four): opens `route`, and runs `action` first when set. */
export type OSQuickAction = {
  id: string;
  title: string;
  subtitle?: string;
  symbol: SFSymbol;
  route: string;
  action?: string;
};

/** A Control Center, Lock Screen or Action button control. `toggle` reports its new `isOn` with the action. */
export type OSControl = {
  title: string;
  symbol: SFSymbol;
  symbolOff?: SFSymbol;
  onLabel?: string;
  offLabel?: string;
  isOn?: boolean;
  /** Hex, such as "#FF7A1A". */
  tint?: string;
  action?: string;
  route?: string;
};

export type OSConfig = {
  quickActions?: OSQuickAction[];
  controls?: { toggle?: OSControl; button?: OSControl; open?: OSControl };
};

export type OSSource = "shortcuts" | "control" | "quickAction";

export type OSInvocation =
  | { kind: "action"; id: string; source: OSSource; value?: boolean }
  | { kind: "open"; route: string; source: OSSource };

export type OSActionHandler = (
  id: string,
  context: { source: OSSource; value?: boolean },
) => void;
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
