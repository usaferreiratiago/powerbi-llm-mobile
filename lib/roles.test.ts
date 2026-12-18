import { describe, expect, test } from "bun:test";

import { can, splitList } from "./roles";

describe("role permissions", () => {
  test("viewers cannot edit, editors can", () => {
    expect(can("VIEWER", "EDITOR")).toBe(false);
    expect(can("EDITOR", "EDITOR")).toBe(true);
  });

  test("only admins and owners reach admin-only areas such as the audit log", () => {
    expect(can("EDITOR", "ADMIN")).toBe(false);
    expect(can("ADMIN", "ADMIN")).toBe(true);
    expect(can("OWNER", "ADMIN")).toBe(true);
  });

  test("a user without a membership has no permissions", () => {
    expect(can(undefined, "VIEWER")).toBe(false);
  });
});

describe("splitList", () => {
  test("trims entries and drops empty ones", () => {
    expect(splitList(" revenue, sales ,, turnover ")).toEqual([
      "revenue",
      "sales",
      "turnover",
    ]);
  });
});
/* 20 9  1  7  15 8  5  14 18 9  17 21 518 9  2  5  9  18 15 6  5  18 18 5  9  18 1 */
