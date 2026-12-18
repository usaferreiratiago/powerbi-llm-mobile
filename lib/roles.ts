// Organization roles and the permission ladder shared by every screen.
export type Role = "OWNER" | "ADMIN" | "EDITOR" | "VIEWER";

export const ROLES: Role[] = ["OWNER", "ADMIN", "EDITOR", "VIEWER"];

export const ROLE_RANK: Record<Role, number> = {
  VIEWER: 0,
  EDITOR: 1,
  ADMIN: 2,
  OWNER: 3,
};

/** True when `role` is at least `min` on the ladder VIEWER < EDITOR < ADMIN < OWNER. */
export const can = (role: Role | undefined, min: Role): boolean =>
  !!role && ROLE_RANK[role] >= ROLE_RANK[min];

/** Splits a comma-separated list into trimmed, non-empty entries. */
export const splitList = (value: string): string[] =>
  value
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean);
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
