import type { MemberRole } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { getStorageAdapter } from "@/lib/storage";
import { writeAuditLog } from "@/modules/audit/audit-service";
import { isClerkConfigured, verifyPassword } from "@/modules/auth/auth-adapter";
import type { TenantContext } from "@/modules/auth/tenant-guard";

export const resetOrganizationSchema = z.object({
  password: z.string().optional().default(""),
  confirmPhrase: z.string().trim().min(1, "Frasa konfirmasi wajib diisi."),
  deleteStorageFiles: z.boolean().default(true),
});

export interface ResetGuardInput {
  role: MemberRole;
  orgSlug: string;
  confirmPhrase: string;
  passwordValid: boolean;
}

/**
 * Pure guard check for Organization Reset (unit tested directly).
 * Enforces all 3 safety checks: OWNER role, exact confirm phrase, and password verification.
 */
export function validateResetGuards(input: ResetGuardInput): void {
  if (input.role !== "OWNER") {
    throw new AppError(
      ERROR_CODES.INSUFFICIENT_PERMISSION,
      "Hanya OWNER organisasi yang dapat melakukan Reset Database."
    );
  }

  const expectedPhrase = `RESET ${input.orgSlug}`;
  if (input.confirmPhrase.trim() !== expectedPhrase) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      `Frasa konfirmasi tidak cocok. Ketik persis: ${expectedPhrase}`
    );
  }

  if (!input.passwordValid) {
    throw new AppError(
      ERROR_CODES.UNAUTHENTICATED,
      "Password verifikasi tidak valid."
    );
  }
}

/**
 * Atomically resets all operational data for the active organization ONLY.
 * Preserves the Organization record and all active OWNER memberships.
 * Records a single DATABASE_RESET AuditLog entry after wipe.
 */
export async function resetOrganizationDatabase(
  ctx: TenantContext,
  rawInput: unknown,
  requestId?: string
) {
  // Fast fail role check before parsing password/DB lookup
  if (ctx.role !== "OWNER") {
    throw new AppError(
      ERROR_CODES.INSUFFICIENT_PERMISSION,
      "Hanya OWNER organisasi yang dapat melakukan Reset Database."
    );
  }

  const input = resetOrganizationSchema.parse(rawInput);

  const user = await prisma.user.findUnique({
    where: { id: ctx.user.id },
    select: { passwordHash: true, clerkUserId: true },
  });

  const usingClerkSession = isClerkConfigured() && Boolean(user?.clerkUserId);
  const passwordValid = usingClerkSession
    ? true
    : user?.passwordHash && input.password
      ? await verifyPassword(input.password, user.passwordHash)
      : false;

  validateResetGuards({
    role: ctx.role,
    orgSlug: ctx.organization.slug,
    confirmPhrase: input.confirmPhrase,
    passwordValid,
  });

  const summary = await prisma.$transaction(async (tx) => {
    // Delete sequentially in strict child-to-parent order to satisfy ON DELETE RESTRICT FKs
    const deletedAttachments = await tx.transactionAttachment.deleteMany({
      where: { organizationId: ctx.organizationId },
    });
    const deletedRevisions = await tx.transactionRevision.deleteMany({
      where: { organizationId: ctx.organizationId },
    });
    const deletedDrafts = await tx.transactionDraft.deleteMany({
      where: { organizationId: ctx.organizationId },
    });
    const deletedTransactions = await tx.cashTransaction.deleteMany({
      where: { organizationId: ctx.organizationId },
    });
    const deletedShareLinks = await tx.publicReportLink.deleteMany({
      where: { organizationId: ctx.organizationId },
    });
    const deletedEvents = await tx.event.deleteMany({
      where: { organizationId: ctx.organizationId },
    });
    const deletedCategories = await tx.category.deleteMany({
      where: { organizationId: ctx.organizationId },
    });
    const deletedAccounts = await tx.cashAccount.deleteMany({
      where: { organizationId: ctx.organizationId },
    });
    const deletedInvitations = await tx.organizationInvitation.deleteMany({
      where: { organizationId: ctx.organizationId },
    });
    const deletedImportErrors = await tx.importRowError.deleteMany({
      where: { organizationId: ctx.organizationId },
    });
    const deletedImportJobs = await tx.importJob.deleteMany({
      where: { organizationId: ctx.organizationId },
    });
    const deletedSettings = await tx.organizationSetting.deleteMany({
      where: { organizationId: ctx.organizationId },
    });
    const deletedIdempotency = await tx.apiIdempotency.deleteMany({
      where: { organizationId: ctx.organizationId },
    });
    const deletedOldAuditLogs = await tx.auditLog.deleteMany({
      where: { organizationId: ctx.organizationId },
    });
    const deletedNonOwnerMembers = await tx.organizationMember.deleteMany({
      where: {
        organizationId: ctx.organizationId,
        NOT: {
          role: "OWNER",
          status: "ACTIVE",
        },
      },
    });

    const counts = {
      attachments: deletedAttachments.count,
      revisions: deletedRevisions.count,
      drafts: deletedDrafts.count,
      transactions: deletedTransactions.count,
      shareLinks: deletedShareLinks.count,
      events: deletedEvents.count,
      categories: deletedCategories.count,
      accounts: deletedAccounts.count,
      invitations: deletedInvitations.count,
      importErrors: deletedImportErrors.count,
      importJobs: deletedImportJobs.count,
      settings: deletedSettings.count,
      idempotencyKeys: deletedIdempotency.count,
      previousAuditLogs: deletedOldAuditLogs.count,
      nonOwnerMembers: deletedNonOwnerMembers.count,
    };

    await writeAuditLog(tx, {
      organizationId: ctx.organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: "DATABASE_RESET",
      entityType: "Organization",
      entityId: ctx.organizationId,
      metadata: {
        organizationSlug: ctx.organization.slug,
        deleteStorageFiles: input.deleteStorageFiles,
        deletedCounts: counts,
      },
      requestId,
    });

    return counts;
  }, { maxWait: 10000, timeout: 30000 });

  // Delete tenant storage objects outside DB transaction (best-effort; no-op if unconfigured)
  let deletedStorageObjects = 0;
  if (input.deleteStorageFiles) {
    try {
      const storage = getStorageAdapter();
      const result = await storage.deleteByPrefix(`org/${ctx.organizationId}/`);
      deletedStorageObjects = result.deletedCount;
    } catch {
      deletedStorageObjects = 0;
    }
  }

  return {
    reset: true,
    organizationId: ctx.organizationId,
    organizationSlug: ctx.organization.slug,
    deletedCounts: summary,
    deletedStorageObjects,
    resetAt: new Date().toISOString(),
  };
}
