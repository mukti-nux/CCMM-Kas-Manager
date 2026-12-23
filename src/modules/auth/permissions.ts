import type { MemberRole } from "@prisma/client";
import { AppError, ERROR_CODES } from "@/lib/errors";

export const PERMISSIONS = {
  DASHBOARD_READ: "dashboard:read",
  TRANSACTIONS_READ: "transactions:read",
  TRANSACTIONS_CREATE: "transactions:create",
  TRANSACTIONS_UPDATE_METADATA: "transactions:update_metadata",
  TRANSACTIONS_VOID: "transactions:void",
  TRANSACTIONS_REVERSE: "transactions:reverse",
  ACCOUNTS_READ: "accounts:read",
  ACCOUNTS_MANAGE: "accounts:manage",
  CATEGORIES_READ: "categories:read",
  CATEGORIES_MANAGE: "categories:manage",
  REPORTS_READ: "reports:read",
  MEMBERS_READ: "members:read",
  MEMBERS_MANAGE: "members:manage",
  INVITATIONS_MANAGE: "invitations:manage",
  SETTINGS_READ: "settings:read",
  SETTINGS_MANAGE: "settings:manage",
  AUDIT_READ: "audit:read",
  ORGANIZATION_UPDATE: "organization:update",
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

const ALL_PERMISSIONS: readonly Permission[] = Object.values(PERMISSIONS);

/**
 * Centralized RBAC permission matrix across the 4 organization roles.
 * Locked decision:
 * - TREASURER CAN manage accounts & categories (Ya*).
 * - Only OWNER/ADMIN can manage members, invitations, settings, and read audit logs.
 * - VIEWER is read-only.
 */
export const ROLE_PERMISSIONS: Readonly<Record<MemberRole, ReadonlySet<Permission>>> = {
  OWNER: new Set<Permission>(ALL_PERMISSIONS),
  ADMIN: new Set<Permission>(ALL_PERMISSIONS),
  TREASURER: new Set<Permission>([
    PERMISSIONS.DASHBOARD_READ,
    PERMISSIONS.TRANSACTIONS_READ,
    PERMISSIONS.TRANSACTIONS_CREATE,
    PERMISSIONS.TRANSACTIONS_UPDATE_METADATA,
    PERMISSIONS.TRANSACTIONS_VOID,
    PERMISSIONS.TRANSACTIONS_REVERSE,
    PERMISSIONS.ACCOUNTS_READ,
    PERMISSIONS.ACCOUNTS_MANAGE,
    PERMISSIONS.CATEGORIES_READ,
    PERMISSIONS.CATEGORIES_MANAGE,
    PERMISSIONS.REPORTS_READ,
    PERMISSIONS.MEMBERS_READ,
  ]),
  VIEWER: new Set<Permission>([
    PERMISSIONS.DASHBOARD_READ,
    PERMISSIONS.TRANSACTIONS_READ,
    PERMISSIONS.ACCOUNTS_READ,
    PERMISSIONS.CATEGORIES_READ,
    PERMISSIONS.REPORTS_READ,
    PERMISSIONS.MEMBERS_READ,
  ]),
};

export function hasPermission(role: MemberRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.has(permission) ?? false;
}

export function assertPermission(role: MemberRole, permission: Permission): void {
  if (!hasPermission(role, permission)) {
    throw new AppError(
      ERROR_CODES.INSUFFICIENT_PERMISSION,
      "Anda tidak memiliki izin untuk melakukan operasi ini."
    );
  }
}

export function getRolePermissions(role: MemberRole): Permission[] {
  return Array.from(ROLE_PERMISSIONS[role] ?? []);
}
