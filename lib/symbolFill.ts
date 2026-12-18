import type { SymbolViewProps } from "expo-symbols";

export type MaterialWeight = Extract<
  NonNullable<SymbolViewProps["weight"]>,
  { android: unknown }
>["android"];

// iOS draws SF Symbols natively, so it loads neither Material font.
export const regularWeight: MaterialWeight | undefined = undefined;
export const filledWeight: MaterialWeight | undefined = undefined;
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
