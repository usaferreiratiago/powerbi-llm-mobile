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
    expect(splitList(" revenue, sales ,, turnover ")).toEqual(["revenue", "sales", "turnover"]);
  });
});
