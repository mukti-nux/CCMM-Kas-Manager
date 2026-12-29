import type { EventStatus, TransactionStatus, TransactionType } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { addMoney, formatMoneyString, subMoney, toDecimal } from "@/lib/money";
import { getStorageAdapter } from "@/lib/storage";
import { writeAuditLog } from "@/modules/audit/audit-service";
import { assertValidUuid, type TenantContext } from "@/modules/auth/tenant-guard";

const optionalNonNegativeDecimalSchema = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined || val === null || String(val).trim() === "") {
      return null;
    }
    return String(val).trim();
  })
  .refine(
    (val) => val === null || /^\d+(\.\d{1,2})?$/.test(val),
    "Anggaran harus berupa angka desimal valid (maksimal 2 desimal)."
  )
  .refine(
    (val) => val === null || toDecimal(val).gte(0),
    "Anggaran tidak boleh negatif."
  )
  .transform((val) => (val === null ? null : formatMoneyString(val)));

const optionalDateSchema = z
  .union([z.string(), z.null()])
  .optional()
  .transform((val) => {
    if (!val || !val.trim()) return null;
    return val.trim();
  })
  .refine((val) => {
    if (val === null) return true;
    const d = new Date(val);
    return !Number.isNaN(d.getTime());
  }, "Format tanggal tidak valid.");

export const createEventSchema = z.object({
  name: z.string().trim().min(2, "Nama event minimal 2 karakter.").max(120),
  description: z.string().trim().max(1000).nullable().optional(),
  startDate: optionalDateSchema,
  endDate: optionalDateSchema,
  budget: optionalNonNegativeDecimalSchema,
  status: z.enum(["ACTIVE", "COMPLETED", "ARCHIVED"]).default("ACTIVE"),
});

export const updateEventSchema = z.object({
  name: z.string().trim().min(2).max(120).optional(),
  description: z.string().trim().max(1000).nullable().optional(),
  startDate: optionalDateSchema,
  endDate: optionalDateSchema,
  budget: optionalNonNegativeDecimalSchema,
  status: z.enum(["ACTIVE", "COMPLETED", "ARCHIVED"]).optional(),
});

export interface EventTransactionInput {
  type: TransactionType;
  status: TransactionStatus;
  amount: string | { toString(): string };
}

/**
 * Pure dynamic Event total calculation using decimal.js (zero JS float math).
 * Only POSTED transactions affect totals; VOIDED transactions are ignored.
 */
export function calculateEventTotals(
  budget: string | { toString(): string } | null | undefined,
  transactions: readonly EventTransactionInput[]
): {
  totalExpense: string;
  totalIncome: string;
  netExpense: string;
  budget: string | null;
  budgetRemaining: string | null;
  postedCount: number;
} {
  let totalExpense = toDecimal(0);
  let totalIncome = toDecimal(0);
  let postedCount = 0;

  for (const tx of transactions) {
    if (tx.status !== "POSTED") continue;
    postedCount += 1;
    if (tx.type === "EXPENSE") {
      totalExpense = addMoney(totalExpense, tx.amount.toString());
    } else if (tx.type === "INCOME") {
      totalIncome = addMoney(totalIncome, tx.amount.toString());
    }
  }

  const netExpense = subMoney(totalExpense, totalIncome);
  const budgetStr =
    budget !== null && budget !== undefined
      ? formatMoneyString(budget.toString())
      : null;
  const budgetRemaining =
    budgetStr !== null
      ? formatMoneyString(subMoney(budgetStr, totalExpense))
      : null;

  return {
    totalExpense: formatMoneyString(totalExpense),
    totalIncome: formatMoneyString(totalIncome),
    netExpense: formatMoneyString(netExpense),
    budget: budgetStr,
    budgetRemaining,
    postedCount,
  };
}

function calculateEventTotalsFromAggregates(
  budget: string | { toString(): string } | null | undefined,
  totalExpense: ReturnType<typeof toDecimal>,
  totalIncome: ReturnType<typeof toDecimal>,
  postedCount: number
): {
  totalExpense: string;
  totalIncome: string;
  netExpense: string;
  budget: string | null;
  budgetRemaining: string | null;
  postedCount: number;
} {
  const netExpense = subMoney(totalExpense, totalIncome);
  const budgetStr =
    budget !== null && budget !== undefined
      ? formatMoneyString(budget.toString())
      : null;
  const budgetRemaining =
    budgetStr !== null
      ? formatMoneyString(subMoney(budgetStr, totalExpense))
      : null;

  return {
    totalExpense: formatMoneyString(totalExpense),
    totalIncome: formatMoneyString(totalIncome),
    netExpense: formatMoneyString(netExpense),
    budget: budgetStr,
    budgetRemaining,
    postedCount,
  };
}

export async function listEvents(
  ctx: TenantContext,
  options: { status?: EventStatus; search?: string } = {}
) {
  const events = await prisma.event.findMany({
    where: {
      organizationId: ctx.organizationId,
      ...(options.status ? { status: options.status } : {}),
      ...(options.search
        ? {
            OR: [
              { name: { contains: options.search, mode: "insensitive" } },
              { description: { contains: options.search, mode: "insensitive" } },
            ],
          }
        : {}),
    },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    select: {
      id: true,
      name: true,
      description: true,
      startDate: true,
      endDate: true,
      budget: true,
      status: true,
      createdAt: true,
      updatedAt: true,
      _count: {
        select: {
          shareLinks: { where: { isActive: true } },
        },
      },
    },
  });

  const eventIds = events.map((ev) => ev.id);

  const grouped =
    eventIds.length > 0
      ? await prisma.cashTransaction.groupBy({
          by: ["eventId", "type"],
          where: {
            organizationId: ctx.organizationId,
            eventId: { in: eventIds },
            status: "POSTED",
          },
          _sum: { amount: true },
          _count: { _all: true },
        })
      : [];

  const totalsByEvent = new Map<
    string,
    {
      expense: ReturnType<typeof toDecimal>;
      income: ReturnType<typeof toDecimal>;
      count: number;
    }
  >();

  for (const row of grouped) {
    if (!row.eventId) continue;
    const entry = totalsByEvent.get(row.eventId) ?? {
      expense: toDecimal(0),
      income: toDecimal(0),
      count: 0,
    };
    const sumValue = row._sum.amount ? row._sum.amount.toString() : "0";
    if (row.type === "EXPENSE") {
      entry.expense = addMoney(entry.expense, sumValue);
    } else if (row.type === "INCOME") {
      entry.income = addMoney(entry.income, sumValue);
    }
    entry.count += row._count._all;
    totalsByEvent.set(row.eventId, entry);
  }

  return {
    items: events.map((ev) => {
      const agg = totalsByEvent.get(ev.id);
      const totals = calculateEventTotalsFromAggregates(
        ev.budget,
        agg?.expense ?? toDecimal(0),
        agg?.income ?? toDecimal(0),
        agg?.count ?? 0
      );
      return {
        id: ev.id,
        name: ev.name,
        description: ev.description,
        startDate: ev.startDate ? ev.startDate.toISOString() : null,
        endDate: ev.endDate ? ev.endDate.toISOString() : null,
        status: ev.status,
        budget: totals.budget,
        totalExpense: totals.totalExpense,
        totalIncome: totals.totalIncome,
        netExpense: totals.netExpense,
        budgetRemaining: totals.budgetRemaining,
        transactionCount: totals.postedCount,
        activeShareLinkCount: ev._count.shareLinks,
        createdAt: ev.createdAt.toISOString(),
        updatedAt: ev.updatedAt.toISOString(),
      };
    }),
    currency: ctx.organization.currency,
  };
}

export async function createEvent(
  ctx: TenantContext,
  rawInput: unknown,
  requestId?: string
) {
  const input = createEventSchema.parse(rawInput);

  const created = await prisma.$transaction(async (tx) => {
    const ev = await tx.event.create({
      data: {
        organizationId: ctx.organizationId,
        name: input.name,
        description: input.description ?? null,
        startDate: input.startDate ? new Date(input.startDate) : null,
        endDate: input.endDate ? new Date(input.endDate) : null,
        budget: input.budget,
        status: input.status,
        createdByUserId: ctx.user.id,
      },
    });

    await writeAuditLog(tx, {
      organizationId: ctx.organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: "EVENT_CREATED",
      entityType: "Event",
      entityId: ev.id,
      metadata: {
        name: ev.name,
        status: ev.status,
        budget: ev.budget ? formatMoneyString(ev.budget.toString()) : null,
      },
      requestId,
    });

    return ev;
  });

  return {
    id: created.id,
    name: created.name,
    description: created.description,
    startDate: created.startDate ? created.startDate.toISOString() : null,
    endDate: created.endDate ? created.endDate.toISOString() : null,
    budget: created.budget ? formatMoneyString(created.budget.toString()) : null,
    status: created.status,
    totalExpense: "0.00",
    totalIncome: "0.00",
    netExpense: "0.00",
    budgetRemaining: created.budget
      ? formatMoneyString(created.budget.toString())
      : null,
    transactionCount: 0,
    createdAt: created.createdAt.toISOString(),
    updatedAt: created.updatedAt.toISOString(),
  };
}

export async function getEventDetail(ctx: TenantContext, eventId: string) {
  assertValidUuid(eventId, "eventId");

  const [ev, groupedTotals, transactions] = await Promise.all([
    prisma.event.findFirst({
      where: {
        id: eventId,
        organizationId: ctx.organizationId,
      },
      select: {
        id: true,
        name: true,
        description: true,
        startDate: true,
        endDate: true,
        budget: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        shareLinks: {
          orderBy: { createdAt: "desc" },
          select: {
            id: true,
            title: true,
            codeDisplay: true,
            isActive: true,
            expiresAt: true,
            createdAt: true,
            revokedAt: true,
          },
        },
      },
    }),
    prisma.cashTransaction.groupBy({
      by: ["type"],
      where: {
        organizationId: ctx.organizationId,
        eventId,
        status: "POSTED",
      },
      _sum: { amount: true },
      _count: { _all: true },
    }),
    prisma.cashTransaction.findMany({
      where: {
        organizationId: ctx.organizationId,
        eventId,
      },
      orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
      select: {
        id: true,
        type: true,
        status: true,
        amount: true,
        quantity: true,
        unit: true,
        description: true,
        occurredAt: true,
        source: true,
        account: { select: { id: true, name: true, type: true } },
        category: { select: { id: true, name: true, type: true } },
        createdBy: {
          select: {
            user: {
              select: {
                id: true,
                name: true,
                email: true,
                avatarStorageKey: true,
              },
            },
          },
        },
        attachments: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            kind: true,
            originalName: true,
            mimeType: true,
            sizeBytes: true,
            createdAt: true,
          },
        },
      },
    }),
  ]);

  if (!ev) {
    throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, "Event tidak ditemukan.");
  }

  let totalExpense = toDecimal(0);
  let totalIncome = toDecimal(0);
  let postedCount = 0;

  for (const row of groupedTotals) {
    const sumValue = row._sum.amount ? row._sum.amount.toString() : "0";
    if (row.type === "EXPENSE") {
      totalExpense = addMoney(totalExpense, sumValue);
    } else if (row.type === "INCOME") {
      totalIncome = addMoney(totalIncome, sumValue);
    }
    postedCount += row._count._all;
  }

  const totals = calculateEventTotalsFromAggregates(
    ev.budget,
    totalExpense,
    totalIncome,
    postedCount
  );

  return {
    id: ev.id,
    name: ev.name,
    description: ev.description,
    startDate: ev.startDate ? ev.startDate.toISOString() : null,
    endDate: ev.endDate ? ev.endDate.toISOString() : null,
    status: ev.status,
    currency: ctx.organization.currency,
    ...totals,
    transactions: transactions.map((t) => ({
      id: t.id,
      type: t.type,
      status: t.status,
      amount: formatMoneyString(t.amount.toString()),
      quantity: t.quantity ? t.quantity.toString() : null,
      unit: t.unit,
      description: t.description,
      occurredAt: t.occurredAt.toISOString(),
      source: t.source,
      account: t.account,
      category: t.category,
      createdBy: {
        id: t.createdBy.user.id,
        name: t.createdBy.user.name,
        email: t.createdBy.user.email,
        hasAvatar: Boolean(t.createdBy.user.avatarStorageKey),
      },
      attachments: t.attachments.map((a) => ({
        id: a.id,
        kind: a.kind,
        originalName: a.originalName,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
        createdAt: a.createdAt.toISOString(),
      })),
    })),
    shareLinks: ev.shareLinks.map((l) => ({
      id: l.id,
      title: l.title,
      code: l.codeDisplay,
      isActive: l.isActive,
      expiresAt: l.expiresAt ? l.expiresAt.toISOString() : null,
      createdAt: l.createdAt.toISOString(),
      revokedAt: l.revokedAt ? l.revokedAt.toISOString() : null,
    })),
    createdAt: ev.createdAt.toISOString(),
    updatedAt: ev.updatedAt.toISOString(),
  };
}

export async function updateEvent(
  ctx: TenantContext,
  eventId: string,
  rawInput: unknown,
  requestId?: string
) {
  assertValidUuid(eventId, "eventId");
  const input = updateEventSchema.parse(rawInput);

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.event.findFirst({
      where: {
        id: eventId,
        organizationId: ctx.organizationId,
      },
    });

    if (!existing) {
      throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, "Event tidak ditemukan.");
    }

    const saved = await tx.event.update({
      where: { id: existing.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.startDate !== undefined
          ? { startDate: input.startDate ? new Date(input.startDate) : null }
          : {}),
        ...(input.endDate !== undefined
          ? { endDate: input.endDate ? new Date(input.endDate) : null }
          : {}),
        ...(input.budget !== undefined ? { budget: input.budget } : {}),
        ...(input.status !== undefined ? { status: input.status } : {}),
      },
    });

    await writeAuditLog(tx, {
      organizationId: ctx.organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: "EVENT_UPDATED",
      entityType: "Event",
      entityId: saved.id,
      metadata: {
        before: {
          name: existing.name,
          status: existing.status,
          budget: existing.budget ? formatMoneyString(existing.budget.toString()) : null,
        },
        after: {
          name: saved.name,
          status: saved.status,
          budget: saved.budget ? formatMoneyString(saved.budget.toString()) : null,
        },
      },
      requestId,
    });

    return saved;
  });

  return {
    id: updated.id,
    name: updated.name,
    description: updated.description,
    startDate: updated.startDate ? updated.startDate.toISOString() : null,
    endDate: updated.endDate ? updated.endDate.toISOString() : null,
    budget: updated.budget ? formatMoneyString(updated.budget.toString()) : null,
    status: updated.status,
    updatedAt: updated.updatedAt.toISOString(),
  };
}

/**
 * Permanently deletes an Event along with all its transactions, attachments,
 * revisions, and public share links inside a single DB transaction so account
 * balances automatically revert without violating any Restrict foreign keys.
 */
export async function deleteEvent(
  ctx: TenantContext,
  eventId: string,
  requestId?: string
) {
  assertValidUuid(eventId, "eventId");

  const result = await prisma.$transaction(async (tx) => {
    const event = await tx.event.findFirst({
      where: {
        id: eventId,
        organizationId: ctx.organizationId,
      },
      select: {
        id: true,
        name: true,
        status: true,
      },
    });

    if (!event) {
      throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, "Event tidak ditemukan.");
    }

    const eventTransactions = await tx.cashTransaction.findMany({
      where: {
        organizationId: ctx.organizationId,
        eventId: event.id,
      },
      select: {
        id: true,
        amount: true,
        type: true,
        status: true,
      },
    });

    const txIds = eventTransactions.map((t) => t.id);

    const attachments =
      txIds.length > 0
        ? await tx.transactionAttachment.findMany({
            where: {
              organizationId: ctx.organizationId,
              transactionId: { in: txIds },
            },
            select: { storageKey: true },
          })
        : [];
    const storageKeys = attachments.map((a) => a.storageKey);

    if (txIds.length > 0) {
      await tx.cashTransaction.updateMany({
        where: {
          organizationId: ctx.organizationId,
          reversalOfTransactionId: { in: txIds },
        },
        data: { reversalOfTransactionId: null },
      });

      await tx.transactionDraft.updateMany({
        where: {
          organizationId: ctx.organizationId,
          postedTransactionId: { in: txIds },
        },
        data: { postedTransactionId: null },
      });

      await tx.transactionAttachment.deleteMany({
        where: {
          organizationId: ctx.organizationId,
          transactionId: { in: txIds },
        },
      });

      await tx.transactionRevision.deleteMany({
        where: {
          organizationId: ctx.organizationId,
          transactionId: { in: txIds },
        },
      });

      await tx.cashTransaction.deleteMany({
        where: {
          organizationId: ctx.organizationId,
          id: { in: txIds },
        },
      });
    }

    await tx.publicReportLink.deleteMany({
      where: {
        organizationId: ctx.organizationId,
        eventId: event.id,
      },
    });

    await tx.event.delete({
      where: { id: event.id },
    });

    await writeAuditLog(tx, {
      organizationId: ctx.organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: "EVENT_DELETED",
      entityType: "Event",
      entityId: event.id,
      metadata: {
        name: event.name,
        status: event.status,
        deletedTransactionCount: txIds.length,
      },
      requestId,
    });

    return {
      deletedId: event.id,
      deletedTransactionCount: txIds.length,
      storageKeys,
    };
  });

  if (result.storageKeys.length > 0) {
    try {
      const storage = getStorageAdapter();
      await Promise.allSettled(
        result.storageKeys.map((key) => storage.deleteObject(key))
      );
    } catch {
      // Storage cleanup is best-effort if provider is unconfigured
    }
  }

  return {
    deletedId: result.deletedId,
    deletedTransactionCount: result.deletedTransactionCount,
  };
}
