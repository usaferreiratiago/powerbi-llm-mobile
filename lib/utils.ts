import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";

// The radius tokens from tailwind.config.ts, so a caller's rounded-* class replaces a part's own.
const twMerge = extendTailwindMerge({
  extend: { theme: { borderRadius: ["control", "card", "hero"] } },
});

// NativeWind applies conflicting utilities in stylesheet order, not className order.
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
