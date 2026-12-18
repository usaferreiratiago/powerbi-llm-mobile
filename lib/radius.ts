// Corner radii every control, card and hero picks from; tailwind.config.ts maps them to rounded-control / -card / -hero.
export const radius = { control: 8, card: 12, hero: 16 } as const;

// A corner inside another, inset by `inset`, stays concentric with it.
export function innerRadius(outer: number, inset: number): number {
  return Math.max(0, outer - inset);
}
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
