import { z } from "zod";
import { prisma } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { formatMoneyString, toDecimal } from "@/lib/money";
import { writeAuditLog } from "@/modules/audit/audit-service";
import { assertValidUuid, type TenantContext } from "@/modules/auth/tenant-guard";
import { getOrganizationBalances } from "@/modules/balance/balance-service";

const nonNegativeDecimalSchema = z
  .union([z.string(), z.number()])
  .transform((val) => String(val).trim())
  .refine((val) => /^\d+(\.\d{1,2})?$/.test(val), {
    message: "Saldo awal harus berupa angka desimal valid (maksimal 2 desimal).",
  })
  .refine((val) => toDecimal(val).gte(0), {
    message: "Saldo awal tidak boleh negatif.",
  })
  .transform((val) => formatMoneyString(val));

export const createAccountSchema = z.object({
  name: z.string().trim().min(2, "Nama rekening minimal 2 karakter.").max(80),
  type: z.enum(["CASH", "BANK", "EWALLET"]),
  openingBalance: nonNegativeDecimalSchema.default("0.00"),
  openingDate: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
    .optional(),
});

export const updateAccountSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  type: z.enum(["CASH", "BANK", "EWALLET"]).optional(),
  openingBalance: nonNegativeDecimalSchema.optional(),
  openingDate: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
    .optional(),
  isActive: z.boolean().optional(),
});

export async function listAccounts(
  ctx: TenantContext,
  options: { includeInactive?: boolean } = {}
) {
  const balances = await getOrganizationBalances(ctx.organizationId, {
    includeInactive: options.includeInactive ?? true,
  });

  return {
    items: balances.accounts,
    totalBalance: balances.totalBalance,
    currency: ctx.organization.currency,
  };
}

export async function createAccount(
  ctx: TenantContext,
  rawInput: unknown,
  requestId?: string
) {
  const input = createAccountSchema.parse(rawInput);
  const openingDate = input.openingDate ? new Date(input.openingDate) : new Date();

  const account = await prisma.$transaction(async (tx) => {
    const created = await tx.cashAccount.create({
      data: {
        organizationId: ctx.organizationId,
        name: input.name,
        type: input.type,
        openingBalance: input.openingBalance,
        openingDate,
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        type: true,
        openingBalance: true,
        openingDate: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    await writeAuditLog(tx, {
      organizationId: ctx.organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: "ACCOUNT_CREATED",
      entityType: "CashAccount",
      entityId: created.id,
      metadata: {
        name: created.name,
        type: created.type,
        openingBalance: formatMoneyString(created.openingBalance.toString()),
      },
      requestId,
    });

    return created;
  });

  return {
    id: account.id,
    name: account.name,
    type: account.type,
    openingBalance: formatMoneyString(account.openingBalance.toString()),
    openingDate: account.openingDate.toISOString(),
    isActive: account.isActive,
    currentBalance: formatMoneyString(account.openingBalance.toString()),
    createdAt: account.createdAt.toISOString(),
    updatedAt: account.updatedAt.toISOString(),
  };
}

export async function updateAccount(
  ctx: TenantContext,
  accountId: string,
  rawInput: unknown,
  requestId?: string
) {
  assertValidUuid(accountId, "accountId");
  const input = updateAccountSchema.parse(rawInput);

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.cashAccount.findFirst({
      where: {
        id: accountId,
        organizationId: ctx.organizationId,
      },
    });

    if (!existing) {
      throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, "Rekening tidak ditemukan.");
    }

    const saved = await tx.cashAccount.update({
      where: { id: existing.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.type !== undefined ? { type: input.type } : {}),
        ...(input.openingBalance !== undefined
          ? { openingBalance: input.openingBalance }
          : {}),
        ...(input.openingDate !== undefined
          ? { openingDate: new Date(input.openingDate) }
          : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
      select: {
        id: true,
        name: true,
        type: true,
        openingBalance: true,
        openingDate: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    await writeAuditLog(tx, {
      organizationId: ctx.organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: input.isActive === false ? "ACCOUNT_DEACTIVATED" : "ACCOUNT_UPDATED",
      entityType: "CashAccount",
      entityId: saved.id,
      metadata: {
        before: {
          name: existing.name,
          type: existing.type,
          openingBalance: formatMoneyString(existing.openingBalance.toString()),
          isActive: existing.isActive,
        },
        after: {
          name: saved.name,
          type: saved.type,
          openingBalance: formatMoneyString(saved.openingBalance.toString()),
          isActive: saved.isActive,
        },
      },
      requestId,
    });

    return saved;
  });

  return {
    id: updated.id,
    name: updated.name,
    type: updated.type,
    openingBalance: formatMoneyString(updated.openingBalance.toString()),
    openingDate: updated.openingDate.toISOString(),
    isActive: updated.isActive,
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
  };
}
