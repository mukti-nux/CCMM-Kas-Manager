import { describe, expect, it } from "vitest";
import { AppError, ERROR_CODES } from "@/lib/errors";
import {
  assertPermission,
  hasPermission,
  PERMISSIONS,
} from "@/modules/auth/permissions";

describe("RBAC permission matrix", () => {
  it("grants OWNER and ADMIN all permissions", () => {
    const allPerms = Object.values(PERMISSIONS);
    for (const perm of allPerms) {
      expect(hasPermission("OWNER", perm)).toBe(true);
      expect(hasPermission("ADMIN", perm)).toBe(true);
    }
  });

  it("allows TREASURER financial operations + accounts/categories, denies admin-only", () => {
    expect(hasPermission("TREASURER", PERMISSIONS.DASHBOARD_READ)).toBe(true);
    expect(hasPermission("TREASURER", PERMISSIONS.TRANSACTIONS_CREATE)).toBe(true);
    expect(hasPermission("TREASURER", PERMISSIONS.TRANSACTIONS_UPDATE_METADATA)).toBe(true);
    expect(hasPermission("TREASURER", PERMISSIONS.TRANSACTIONS_VOID)).toBe(true);
    expect(hasPermission("TREASURER", PERMISSIONS.TRANSACTIONS_REVERSE)).toBe(true);
    expect(hasPermission("TREASURER", PERMISSIONS.ACCOUNTS_MANAGE)).toBe(true);
    expect(hasPermission("TREASURER", PERMISSIONS.CATEGORIES_MANAGE)).toBe(true);

    // Denied for TREASURER
    expect(hasPermission("TREASURER", PERMISSIONS.MEMBERS_MANAGE)).toBe(false);
    expect(hasPermission("TREASURER", PERMISSIONS.INVITATIONS_MANAGE)).toBe(false);
    expect(hasPermission("TREASURER", PERMISSIONS.SETTINGS_MANAGE)).toBe(false);
    expect(hasPermission("TREASURER", PERMISSIONS.AUDIT_READ)).toBe(false);
    expect(hasPermission("TREASURER", PERMISSIONS.ORGANIZATION_UPDATE)).toBe(false);
  });

  it("keeps VIEWER strictly read-only", () => {
    expect(hasPermission("VIEWER", PERMISSIONS.DASHBOARD_READ)).toBe(true);
    expect(hasPermission("VIEWER", PERMISSIONS.TRANSACTIONS_READ)).toBe(true);
    expect(hasPermission("VIEWER", PERMISSIONS.ACCOUNTS_READ)).toBe(true);
    expect(hasPermission("VIEWER", PERMISSIONS.CATEGORIES_READ)).toBe(true);
    expect(hasPermission("VIEWER", PERMISSIONS.REPORTS_READ)).toBe(true);
    expect(hasPermission("VIEWER", PERMISSIONS.MEMBERS_READ)).toBe(true);

    expect(hasPermission("VIEWER", PERMISSIONS.TRANSACTIONS_CREATE)).toBe(false);
    expect(hasPermission("VIEWER", PERMISSIONS.TRANSACTIONS_UPDATE_METADATA)).toBe(false);
    expect(hasPermission("VIEWER", PERMISSIONS.TRANSACTIONS_VOID)).toBe(false);
    expect(hasPermission("VIEWER", PERMISSIONS.TRANSACTIONS_REVERSE)).toBe(false);
    expect(hasPermission("VIEWER", PERMISSIONS.ACCOUNTS_MANAGE)).toBe(false);
    expect(hasPermission("VIEWER", PERMISSIONS.CATEGORIES_MANAGE)).toBe(false);
    expect(hasPermission("VIEWER", PERMISSIONS.MEMBERS_MANAGE)).toBe(false);
    expect(hasPermission("VIEWER", PERMISSIONS.AUDIT_READ)).toBe(false);
  });

  it("throws INSUFFICIENT_PERMISSION AppError from assertPermission", () => {
    expect(() => assertPermission("VIEWER", PERMISSIONS.TRANSACTIONS_CREATE)).toThrow(
      AppError
    );
    try {
      assertPermission("TREASURER", PERMISSIONS.AUDIT_READ);
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe(ERROR_CODES.INSUFFICIENT_PERMISSION);
      expect((err as AppError).status).toBe(403);
    }
  });
});
