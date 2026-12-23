import type { MemberRole, MemberStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { type AuthUser, requireAuthenticatedUser } from "./auth-adapter";
import { assertPermission, type Permission } from "./permissions";

export interface TenantOrganization {
  id: string;
  name: string;
  slug: string;
  currency: string;
  timezone: string;
}

export interface TenantContext {
  user: AuthUser;
  organizationId: string;
  membershipId: string;
  role: MemberRole;
  organization: TenantOrganization;
}

export interface MembershipRecord {
  id: string;
  organizationId: string;
  role: MemberRole;
  status: MemberStatus;
}

const UUID_REGEX =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function assertValidUuid(id: string, label = "ID"): void {
  if (!UUID_REGEX.test(id)) {
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, `${label} tidak valid.`);
  }
}

/**
 * Pure helper for tenant isolation + RBAC check (easily unit tested).
 * Never leaks whether another tenant's organization exists.
 */
export function checkMembershipAccess(
  membership: MembershipRecord | null | undefined,
  requiredPermission?: Permission
): MembershipRecord {
  if (!membership || membership.status !== "ACTIVE") {
    throw new AppError(
      ERROR_CODES.ORGANIZATION_NOT_FOUND,
      "Organisasi tidak ditemukan atau Anda tidak memiliki akses."
    );
  }

  if (requiredPermission) {
    assertPermission(membership.role, requiredPermission);
  }

  return membership;
}

/**
 * Verifies authenticated user, active membership in `organizationId`, and optional RBAC permission.
 * Returns a trusted TenantContext derived solely from server state.
 */
export async function requireTenantContext(
  request: Request,
  organizationId: string,
  requiredPermission?: Permission
): Promise<TenantContext> {
  assertValidUuid(organizationId, "organizationId");
  const user = await requireAuthenticatedUser(request);

  const membership = await prisma.organizationMember.findUnique({
    where: {
      organizationId_userId: {
        organizationId,
        userId: user.id,
      },
    },
    select: {
      id: true,
      organizationId: true,
      role: true,
      status: true,
      organization: {
        select: {
          id: true,
          name: true,
          slug: true,
          currency: true,
          timezone: true,
        },
      },
    },
  });

  const verified = checkMembershipAccess(membership, requiredPermission);

  return {
    user,
    organizationId: verified.organizationId,
    membershipId: verified.id,
    role: verified.role,
    organization: membership!.organization,
  };
}

export function getRequestId(request?: Request): string | undefined {
  if (!request) return undefined;
  return request.headers.get("x-request-id") ?? undefined;
}
