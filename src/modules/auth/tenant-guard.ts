import type { MemberRole, MemberStatus } from "@prisma/client";
import { prisma } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";
import {
  type AuthUser,
  getLocalSessionUserId,
  requireAuthenticatedUser,
} from "./auth-adapter";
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

async function resolveTenantContextForUser(
  user: AuthUser,
  organizationId: string,
  requiredPermission?: Permission
): Promise<TenantContext> {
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

/**
 * Verifies authenticated user, active membership in `organizationId`, and optional RBAC permission.
 * Returns a trusted TenantContext derived solely from server state.
 * For verified local HMAC sessions, resolves user + membership + organization in 1 DB query.
 */
export async function requireTenantContext(
  request: Request,
  organizationId: string,
  requiredPermission?: Permission
): Promise<TenantContext> {
  assertValidUuid(organizationId, "organizationId");

  const localUserId = await getLocalSessionUserId(request);
  if (localUserId) {
    const membership = await prisma.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId,
          userId: localUserId,
        },
      },
      select: {
        id: true,
        organizationId: true,
        role: true,
        status: true,
        user: {
          select: {
            id: true,
            email: true,
            name: true,
            clerkUserId: true,
          },
        },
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

    if (membership) {
      const verified = checkMembershipAccess(membership, requiredPermission);
      return {
        user: membership.user,
        organizationId: verified.organizationId,
        membershipId: verified.id,
        role: verified.role,
        organization: membership.organization,
      };
    }

    // Membership not found for localUserId: distinguish deleted/missing user (401 or Clerk fallback)
    // from valid user lacking membership in this organization (404 ORGANIZATION_NOT_FOUND).
    const fallbackUser = await requireAuthenticatedUser(request);
    if (fallbackUser.id === localUserId) {
      checkMembershipAccess(null, requiredPermission);
    }
    return resolveTenantContextForUser(fallbackUser, organizationId, requiredPermission);
  }

  const user = await requireAuthenticatedUser(request);
  return resolveTenantContextForUser(user, organizationId, requiredPermission);
}

export function getRequestId(request?: Request): string | undefined {
  if (!request) return undefined;
  return request.headers.get("x-request-id") ?? undefined;
}
