import { createHash } from "crypto";
import {
  Prisma,
  type TransactionSource,
  type TransactionStatus,
  type TransactionType,
} from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { formatMoneyString, isPositiveMoney, toDecimal } from "@/lib/money";
import {
  buildStorageKeyEtag,
  matchesIfNoneMatch,
  type BinaryAssetResult,
} from "@/lib/binary-response";
import {
  buildOrgStorageKey,
  getStorageAdapter,
  validateUploadFile,
} from "@/lib/storage";
import { compressImageUploadIfNeeded } from "@/lib/image-compress";
import { writeAuditLog } from "@/modules/audit/audit-service";
import { assertValidUuid, type TenantContext } from "@/modules/auth/tenant-guard";
import { getAccountBalance } from "@/modules/balance/balance-service";

export const IDEMPOTENCY_SCOPE_CREATE = "TRANSACTION_CREATE";

const positiveAmountSchema = z
  .union([z.string(), z.number()])
  .transform((val) => String(val).trim())
  .refine((val) => /^\d+(\.\d{1,2})?$/.test(val), {
    message: "Nominal harus berupa angka desimal valid (maksimal 2 desimal).",
  })
  .refine((val) => isPositiveMoney(val), {
    message: "Nominal transaksi harus lebih besar dari 0.",
  })
  .transform((val) => formatMoneyString(val));

const optionalPositiveQuantitySchema = z
  .union([z.string(), z.number(), z.null()])
  .optional()
  .transform((val) => {
    if (val === undefined || val === null || String(val).trim() === "") {
      return null;
    }
    return String(val).trim();
  })
  .refine(
    (val) => val === null || /^\d+(\.\d{1,3})?$/.test(val),
    "Jumlah (qty) harus berupa angka desimal valid (maksimal 3 desimal)."
  )
  .refine(
    (val) => val === null || toDecimal(val).gt(0),
    "Jumlah (qty) harus lebih besar dari 0."
  );

export const createTransactionSchema = z.object({
  accountId: z.string().uuid("accountId tidak valid."),
  categoryId: z.string().uuid("categoryId tidak valid.").nullable().optional(),
  eventId: z.string().uuid("eventId tidak valid.").nullable().optional(),
  type: z.enum(["INCOME", "EXPENSE"]),
  amount: positiveAmountSchema,
  quantity: optionalPositiveQuantitySchema,
  unit: z.string().trim().max(32).nullable().optional(),
  description: z.string().trim().min(1, "Deskripsi wajib diisi.").max(500),
  occurredAt: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
    .optional(),
});

export const updateTransactionMetadataSchema = z.object({
  categoryId: z.string().uuid("categoryId tidak valid.").nullable().optional(),
  eventId: z.string().uuid("eventId tidak valid.").nullable().optional(),
  quantity: optionalPositiveQuantitySchema,
  unit: z.string().trim().max(32).nullable().optional(),
  description: z.string().trim().min(1, "Deskripsi wajib diisi.").max(500).optional(),
  occurredAt: z
    .string()
    .datetime({ offset: true })
    .or(z.string().regex(/^\d{4}-\d{2}-\d{2}$/))
    .optional(),
});

export const reasonSchema = z.object({
  reason: z.string().trim().min(3, "Alasan minimal 3 karakter.").max(500),
});

export interface ListTransactionsQuery {
  page?: number;
  limit?: number;
  accountId?: string;
  categoryId?: string;
  eventId?: string;
  type?: TransactionType;
  status?: TransactionStatus;
  from?: Date;
  to?: Date;
  search?: string;
}

export function hashTransactionRequestPayload(payload: {
  accountId: string;
  categoryId?: string | null;
  type: TransactionType;
  amount: string;
  description: string;
  occurredAt: string;
}): string {
  const canonical = JSON.stringify({
    accountId: payload.accountId,
    categoryId: payload.categoryId ?? null,
    type: payload.type,
    amount: formatMoneyString(payload.amount),
    description: payload.description.trim(),
    occurredAt: payload.occurredAt,
  });
  return createHash("sha256").update(canonical).digest("hex");
}

export interface StoredIdempotencyRecord {
  requestHash: string | null;
  responseStatus: number;
  responseBody: unknown;
}

/**
 * Pure idempotency evaluator (unit tested directly).
 * - Returns { action: "replay" } when requestHash matches stored record.
 * - Throws IDEMPOTENCY_CONFLICT when same key is reused with a different payload.
 */
export function evaluateIdempotencyEntry(
  existing: StoredIdempotencyRecord | null | undefined,
  incomingHash: string
):
  | { action: "proceed" }
  | { action: "replay"; status: number; body: unknown } {
  if (!existing) {
    return { action: "proceed" };
  }
  if (existing.requestHash && existing.requestHash !== incomingHash) {
    throw new AppError(
      ERROR_CODES.IDEMPOTENCY_CONFLICT,
      "Idempotency-Key sudah digunakan untuk payload transaksi yang berbeda."
    );
  }
  return {
    action: "replay",
    status: existing.responseStatus,
    body: existing.responseBody,
  };
}

function isPrismaUniqueError(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === "P2002"
  );
}

const TRANSACTION_LIST_SELECT = {
  id: true,
  organizationId: true,
  accountId: true,
  categoryId: true,
  eventId: true,
  type: true,
  amount: true,
  quantity: true,
  unit: true,
  description: true,
  occurredAt: true,
  status: true,
  source: true,
  createdByUserId: true,
  voidedAt: true,
  voidReason: true,
  voidedByUserId: true,
  reversalOfTransactionId: true,
  createdAt: true,
  updatedAt: true,
  account: {
    select: {
      id: true,
      name: true,
      type: true,
    },
  },
  category: {
    select: {
      id: true,
      name: true,
      type: true,
    },
  },
  event: {
    select: {
      id: true,
      name: true,
      status: true,
    },
  },
  createdBy: {
    select: {
      user: {
        select: { id: true, name: true, email: true, avatarStorageKey: true },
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
  reversedBy: {
    select: { id: true },
  },
} satisfies Prisma.CashTransactionSelect;

type SelectedTransaction = Prisma.CashTransactionGetPayload<{
  select: typeof TRANSACTION_LIST_SELECT;
}>;

export function serializeTransaction(tx: SelectedTransaction) {
  return {
    id: tx.id,
    organizationId: tx.organizationId,
    accountId: tx.accountId,
    categoryId: tx.categoryId,
    eventId: tx.eventId,
    type: tx.type,
    amount: formatMoneyString(tx.amount.toString()),
    quantity: tx.quantity ? tx.quantity.toString() : null,
    unit: tx.unit,
    description: tx.description,
    occurredAt: tx.occurredAt.toISOString(),
    status: tx.status,
    source: tx.source,
    createdByUserId: tx.createdByUserId,
    createdBy: tx.createdBy?.user
      ? {
          id: tx.createdBy.user.id,
          name: tx.createdBy.user.name,
          email: tx.createdBy.user.email,
          hasAvatar: Boolean(tx.createdBy.user.avatarStorageKey),
        }
      : null,
    account: tx.account,
    category: tx.category,
    event: tx.event,
    attachments: tx.attachments.map((a) => ({
      id: a.id,
      kind: a.kind,
      originalName: a.originalName,
      mimeType: a.mimeType,
      sizeBytes: a.sizeBytes,
      createdAt: a.createdAt.toISOString(),
    })),
    voidedAt: tx.voidedAt ? tx.voidedAt.toISOString() : null,
    voidReason: tx.voidReason,
    voidedByUserId: tx.voidedByUserId,
    reversalOfTransactionId: tx.reversalOfTransactionId,
    reversedByTransactionId: tx.reversedBy?.id ?? null,
    createdAt: tx.createdAt.toISOString(),
    updatedAt: tx.updatedAt.toISOString(),
  };
}

export async function listTransactions(
  ctx: TenantContext,
  query: ListTransactionsQuery = {}
) {
  const page = Math.max(1, query.page ?? 1);
  const limit = Math.min(100, Math.max(1, query.limit ?? 20));
  const skip = (page - 1) * limit;

  const where: Prisma.CashTransactionWhereInput = {
    organizationId: ctx.organizationId,
    ...(query.accountId ? { accountId: query.accountId } : {}),
    ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    ...(query.eventId ? { eventId: query.eventId } : {}),
    ...(query.type ? { type: query.type } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.from || query.to
      ? {
          occurredAt: {
            ...(query.from ? { gte: query.from } : {}),
            ...(query.to ? { lte: query.to } : {}),
          },
        }
      : {}),
    ...(query.search
      ? {
          OR: [
            { description: { contains: query.search, mode: "insensitive" } },
            { category: { name: { contains: query.search, mode: "insensitive" } } },
            { account: { name: { contains: query.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const [total, rows] = await Promise.all([
    prisma.cashTransaction.count({ where }),
    prisma.cashTransaction.findMany({
      where,
      orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
      skip,
      take: limit,
      select: TRANSACTION_LIST_SELECT,
    }),
  ]);

  return {
    items: rows.map(serializeTransaction),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}

export async function getTransactionDetail(ctx: TenantContext, transactionId: string) {
  assertValidUuid(transactionId, "transactionId");

  const tx = await prisma.cashTransaction.findFirst({
    where: {
      id: transactionId,
      organizationId: ctx.organizationId,
    },
    select: {
      ...TRANSACTION_LIST_SELECT,
      voidedBy: {
        select: {
          user: {
            select: { id: true, name: true, email: true },
          },
        },
      },
      reversalOf: {
        select: {
          id: true,
          type: true,
          amount: true,
          description: true,
          occurredAt: true,
        },
      },
      revisions: {
        orderBy: { createdAt: "desc" },
        select: {
          id: true,
          action: true,
          reason: true,
          beforeJson: true,
          afterJson: true,
          createdAt: true,
          actor: {
            select: {
              user: {
                select: { id: true, name: true, email: true },
              },
            },
          },
        },
      },
    },
  });

  if (!tx) {
    throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, "Transaksi tidak ditemukan.");
  }

  return {
    ...serializeTransaction(tx),
    voidedBy: tx.voidedBy?.user ?? null,
    reversalOf: tx.reversalOf
      ? {
          id: tx.reversalOf.id,
          type: tx.reversalOf.type,
          amount: formatMoneyString(tx.reversalOf.amount.toString()),
          description: tx.reversalOf.description,
          occurredAt: tx.reversalOf.occurredAt.toISOString(),
        }
      : null,
    revisions: tx.revisions.map((r) => ({
      id: r.id,
      action: r.action,
      reason: r.reason,
      beforeJson: r.beforeJson,
      afterJson: r.afterJson,
      actor: r.actor.user,
      createdAt: r.createdAt.toISOString(),
    })),
  };
}

export interface CreateTransactionOptions {
  idempotencyKey?: string | null;
  requestId?: string;
  source?: TransactionSource;
}

/**
 * Atomic transaction creation with idempotency, tenant verification, revision, and audit log.
 * Server derives organizationId, createdByUserId, and source (default WEB).
 */
export async function createTransaction(
  ctx: TenantContext,
  rawInput: unknown,
  options: CreateTransactionOptions = {}
): Promise<{
  status: number;
  isReplay: boolean;
  data: {
    transaction: ReturnType<typeof serializeTransaction>;
    balance: { accountId: string; amount: string; currency: string };
  };
}> {
  const input = createTransactionSchema.parse(rawInput);
  const occurredAtDate = input.occurredAt ? new Date(input.occurredAt) : new Date();
  if (Number.isNaN(occurredAtDate.getTime())) {
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, "Tanggal kejadian tidak valid.");
  }

  const normalizedKey = options.idempotencyKey?.trim() || null;
  const source: TransactionSource = options.source ?? "WEB";
  const requestHash = hashTransactionRequestPayload({
    accountId: input.accountId,
    categoryId: input.categoryId ?? null,
    type: input.type,
    amount: input.amount,
    description: input.description,
    occurredAt: input.occurredAt ? occurredAtDate.toISOString() : "NOW",
  });

  try {
    return await prisma.$transaction(async (tx) => {
      if (normalizedKey) {
        const existingKey = await tx.apiIdempotency.findUnique({
          where: {
            organizationId_scope_key: {
              organizationId: ctx.organizationId,
              scope: IDEMPOTENCY_SCOPE_CREATE,
              key: normalizedKey,
            },
          },
          select: {
            requestHash: true,
            responseStatus: true,
            responseBody: true,
          },
        });

        const decision = evaluateIdempotencyEntry(existingKey, requestHash);
        if (decision.action === "replay") {
          return {
            status: decision.status,
            isReplay: true,
            data: decision.body as {
              transaction: ReturnType<typeof serializeTransaction>;
              balance: { accountId: string; amount: string; currency: string };
            },
          };
        }
      }

      // Verify account, category (if provided), and event (if provided) in parallel
      const [account, category, event] = await Promise.all([
        tx.cashAccount.findFirst({
          where: {
            id: input.accountId,
            organizationId: ctx.organizationId,
          },
          select: { id: true, name: true, isActive: true },
        }),
        input.categoryId
          ? tx.category.findFirst({
              where: {
                id: input.categoryId,
                organizationId: ctx.organizationId,
              },
              select: { id: true, name: true, type: true, isActive: true },
            })
          : Promise.resolve(null),
        input.eventId
          ? tx.event.findFirst({
              where: {
                id: input.eventId,
                organizationId: ctx.organizationId,
              },
              select: { id: true },
            })
          : Promise.resolve(null),
      ]);

      if (!account) {
        throw new AppError(
          ERROR_CODES.RESOURCE_NOT_FOUND,
          "Rekening tidak ditemukan pada organisasi ini."
        );
      }
      if (!account.isActive) {
        throw new AppError(
          ERROR_CODES.VALIDATION_ERROR,
          "Rekening sudah dinonaktifkan dan tidak dapat menerima transaksi baru."
        );
      }

      if (input.categoryId) {
        if (!category) {
          throw new AppError(
            ERROR_CODES.RESOURCE_NOT_FOUND,
            "Kategori tidak ditemukan pada organisasi ini."
          );
        }
        if (!category.isActive) {
          throw new AppError(
            ERROR_CODES.VALIDATION_ERROR,
            "Kategori sudah dinonaktifkan."
          );
        }
        if (category.type !== input.type) {
          throw new AppError(
            ERROR_CODES.VALIDATION_ERROR,
            `Tipe kategori (${category.type}) tidak sesuai dengan tipe transaksi (${input.type}).`
          );
        }
      }

      if (input.eventId && !event) {
        throw new AppError(
          ERROR_CODES.RESOURCE_NOT_FOUND,
          "Event tidak ditemukan pada organisasi ini."
        );
      }

      const created = await tx.cashTransaction.create({
        data: {
          organizationId: ctx.organizationId,
          accountId: input.accountId,
          categoryId: input.categoryId ?? null,
          eventId: input.eventId ?? null,
          type: input.type,
          amount: input.amount,
          quantity: input.quantity ?? null,
          unit: input.unit ?? null,
          description: input.description,
          occurredAt: occurredAtDate,
          status: "POSTED",
          source,
          createdByUserId: ctx.user.id,
        },
        select: TRANSACTION_LIST_SELECT,
      });

      const serialized = serializeTransaction(created);

      await tx.transactionRevision.create({
        data: {
          organizationId: ctx.organizationId,
          transactionId: created.id,
          action: "CREATED",
          actorUserId: ctx.user.id,
          afterJson: {
            type: serialized.type,
            amount: serialized.amount,
            accountId: serialized.accountId,
            categoryId: serialized.categoryId,
            description: serialized.description,
            occurredAt: serialized.occurredAt,
            status: serialized.status,
            source: serialized.source,
          },
        },
      });

      await writeAuditLog(tx, {
        organizationId: ctx.organizationId,
        actorType: "USER",
        actorUserId: ctx.user.id,
        action: "TRANSACTION_CREATED",
        entityType: "CashTransaction",
        entityId: created.id,
        metadata: {
          type: serialized.type,
          amount: serialized.amount,
          accountId: serialized.accountId,
          categoryId: serialized.categoryId,
          source: serialized.source,
          idempotencyKey: normalizedKey ? "present" : "none",
        },
        requestId: options.requestId,
      });

      const balanceInfo = await getAccountBalance(
        tx,
        ctx.organizationId,
        input.accountId,
        { currency: ctx.organization.currency }
      );

      const responseData = {
        transaction: serialized,
        balance: {
          accountId: balanceInfo.accountId,
          amount: balanceInfo.amount,
          currency: balanceInfo.currency,
        },
      };

      if (normalizedKey) {
        await tx.apiIdempotency.create({
          data: {
            organizationId: ctx.organizationId,
            scope: IDEMPOTENCY_SCOPE_CREATE,
            key: normalizedKey,
            requestHash,
            responseStatus: 201,
            responseBody: responseData as unknown as Prisma.InputJsonValue,
          },
        });
      }

      return {
        status: 201,
        isReplay: false,
        data: responseData,
      };
    }, { maxWait: 10000, timeout: 25000 });
  } catch (error) {
    // Handle concurrent duplicate idempotency key race condition explicitly
    if (normalizedKey && isPrismaUniqueError(error)) {
      const existingKey = await prisma.apiIdempotency.findUnique({
        where: {
          organizationId_scope_key: {
            organizationId: ctx.organizationId,
            scope: IDEMPOTENCY_SCOPE_CREATE,
            key: normalizedKey,
          },
        },
        select: {
          requestHash: true,
          responseStatus: true,
          responseBody: true,
        },
      });

      const decision = evaluateIdempotencyEntry(existingKey, requestHash);
      if (decision.action === "replay") {
        return {
          status: decision.status,
          isReplay: true,
          data: decision.body as {
            transaction: ReturnType<typeof serializeTransaction>;
            balance: { accountId: string; amount: string; currency: string };
          },
        };
      }
    }
    throw error;
  }
}

/**
 * Updates allowed metadata ONLY (categoryId, description, occurredAt).
 * Amount, type, accountId, status, source, and creator are immutable on POSTED transactions.
 */
export async function updateTransactionMetadata(
  ctx: TenantContext,
  transactionId: string,
  rawInput: unknown,
  requestId?: string
) {
  assertValidUuid(transactionId, "transactionId");
  const input = updateTransactionMetadataSchema.parse(rawInput);

  if (
    input.categoryId === undefined &&
    input.eventId === undefined &&
    input.quantity === undefined &&
    input.unit === undefined &&
    input.description === undefined &&
    input.occurredAt === undefined
  ) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      "Tidak ada perubahan metadata yang dikirim."
    );
  }

  return prisma.$transaction(async (tx) => {
    const [existing, category, event] = await Promise.all([
      tx.cashTransaction.findFirst({
        where: {
          id: transactionId,
          organizationId: ctx.organizationId,
        },
        select: TRANSACTION_LIST_SELECT,
      }),
      input.categoryId
        ? tx.category.findFirst({
            where: {
              id: input.categoryId,
              organizationId: ctx.organizationId,
            },
            select: { id: true, type: true, isActive: true },
          })
        : Promise.resolve(null),
      input.eventId
        ? tx.event.findFirst({
            where: {
              id: input.eventId,
              organizationId: ctx.organizationId,
            },
            select: { id: true },
          })
        : Promise.resolve(null),
    ]);

    if (!existing) {
      throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, "Transaksi tidak ditemukan.");
    }

    if (existing.status === "VOIDED") {
      throw new AppError(
        ERROR_CODES.TRANSACTION_ALREADY_VOIDED,
        "Transaksi yang sudah di-void tidak dapat diubah."
      );
    }

    if (input.categoryId) {
      if (!category) {
        throw new AppError(
          ERROR_CODES.RESOURCE_NOT_FOUND,
          "Kategori tidak ditemukan pada organisasi ini."
        );
      }
      if (category.type !== existing.type) {
        throw new AppError(
          ERROR_CODES.VALIDATION_ERROR,
          `Tipe kategori (${category.type}) tidak sesuai dengan tipe transaksi (${existing.type}).`
        );
      }
    }

    if (input.eventId && !event) {
      throw new AppError(
        ERROR_CODES.RESOURCE_NOT_FOUND,
        "Event tidak ditemukan pada organisasi ini."
      );
    }

    const updated = await tx.cashTransaction.update({
      where: { id: existing.id },
      data: {
        ...(input.categoryId !== undefined ? { categoryId: input.categoryId } : {}),
        ...(input.eventId !== undefined ? { eventId: input.eventId } : {}),
        ...(input.quantity !== undefined ? { quantity: input.quantity } : {}),
        ...(input.unit !== undefined ? { unit: input.unit } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.occurredAt !== undefined
          ? { occurredAt: new Date(input.occurredAt) }
          : {}),
      },
      select: TRANSACTION_LIST_SELECT,
    });

    const beforeJson = {
      categoryId: existing.categoryId,
      description: existing.description,
      occurredAt: existing.occurredAt.toISOString(),
    };
    const afterJson = {
      categoryId: updated.categoryId,
      description: updated.description,
      occurredAt: updated.occurredAt.toISOString(),
    };

    await tx.transactionRevision.create({
      data: {
        organizationId: ctx.organizationId,
        transactionId: updated.id,
        action: "METADATA_UPDATED",
        actorUserId: ctx.user.id,
        beforeJson,
        afterJson,
      },
    });

    await writeAuditLog(tx, {
      organizationId: ctx.organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: "TRANSACTION_METADATA_UPDATED",
      entityType: "CashTransaction",
      entityId: updated.id,
      metadata: { before: beforeJson, after: afterJson },
      requestId,
    });

    return serializeTransaction(updated);
  });
}

/**
 * Voids a POSTED transaction atomically with required reason, revision, and audit log.
 * Never hard-deletes transactions.
 */
export async function voidTransaction(
  ctx: TenantContext,
  transactionId: string,
  rawInput: unknown,
  requestId?: string
) {
  assertValidUuid(transactionId, "transactionId");
  const { reason } = reasonSchema.parse(rawInput);

  return prisma.$transaction(async (tx) => {
    const existing = await tx.cashTransaction.findFirst({
      where: {
        id: transactionId,
        organizationId: ctx.organizationId,
      },
      select: {
        id: true,
        status: true,
        amount: true,
        type: true,
        accountId: true,
      },
    });

    if (!existing) {
      throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, "Transaksi tidak ditemukan.");
    }

    if (existing.status === "VOIDED") {
      throw new AppError(
        ERROR_CODES.TRANSACTION_ALREADY_VOIDED,
        "Transaksi sudah di-void sebelumnya."
      );
    }

    const now = new Date();
    const updateResult = await tx.cashTransaction.updateMany({
      where: {
        id: existing.id,
        organizationId: ctx.organizationId,
        status: "POSTED",
      },
      data: {
        status: "VOIDED",
        voidedAt: now,
        voidReason: reason,
        voidedByUserId: ctx.user.id,
      },
    });

    if (updateResult.count === 0) {
      throw new AppError(
        ERROR_CODES.TRANSACTION_ALREADY_VOIDED,
        "Transaksi sudah di-void sebelumnya."
      );
    }

    await tx.transactionRevision.create({
      data: {
        organizationId: ctx.organizationId,
        transactionId: existing.id,
        action: "VOIDED",
        actorUserId: ctx.user.id,
        reason,
        beforeJson: { status: "POSTED" },
        afterJson: { status: "VOIDED", voidedAt: now.toISOString(), voidReason: reason },
      },
    });

    await writeAuditLog(tx, {
      organizationId: ctx.organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: "TRANSACTION_VOIDED",
      entityType: "CashTransaction",
      entityId: existing.id,
      metadata: {
        type: existing.type,
        amount: formatMoneyString(existing.amount.toString()),
        accountId: existing.accountId,
        voidReason: reason,
      },
      requestId,
    });

    const balance = await getAccountBalance(tx, ctx.organizationId, existing.accountId, {
      currency: ctx.organization.currency,
    });

    return {
      transactionId: existing.id,
      status: "VOIDED" as const,
      voidReason: reason,
      voidedAt: now.toISOString(),
      balance: {
        accountId: balance.accountId,
        amount: balance.amount,
        currency: balance.currency,
      },
    };
  });
}

/**
 * Full reversal: creates a new POSTED transaction with opposite type linked via reversalOfTransactionId.
 * Original transaction stays POSTED. Atomic + single-reversal enforced by DB unique constraint.
 */
export async function reverseTransaction(
  ctx: TenantContext,
  transactionId: string,
  rawInput: unknown,
  requestId?: string
) {
  assertValidUuid(transactionId, "transactionId");
  const { reason } = reasonSchema.parse(rawInput);

  try {
    return await prisma.$transaction(async (tx) => {
      const original = await tx.cashTransaction.findFirst({
        where: {
          id: transactionId,
          organizationId: ctx.organizationId,
        },
        select: {
          id: true,
          accountId: true,
          categoryId: true,
          type: true,
          amount: true,
          description: true,
          status: true,
          reversedBy: { select: { id: true } },
        },
      });

      if (!original) {
        throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, "Transaksi tidak ditemukan.");
      }

      if (original.status === "VOIDED") {
        throw new AppError(
          ERROR_CODES.TRANSACTION_ALREADY_VOIDED,
          "Transaksi yang sudah di-void tidak dapat di-reverse."
        );
      }

      if (original.reversedBy) {
        throw new AppError(
          ERROR_CODES.TRANSACTION_ALREADY_REVERSED,
          "Transaksi ini sudah pernah di-reverse sebelumnya."
        );
      }

      const oppositeType: TransactionType =
        original.type === "INCOME" ? "EXPENSE" : "INCOME";
      const amountStr = formatMoneyString(original.amount.toString());

      const reversal = await tx.cashTransaction.create({
        data: {
          organizationId: ctx.organizationId,
          accountId: original.accountId,
          categoryId: original.categoryId,
          type: oppositeType,
          amount: amountStr,
          description: `Reversal: ${original.description} — ${reason}`.slice(0, 500),
          occurredAt: new Date(),
          status: "POSTED",
          source: "WEB",
          createdByUserId: ctx.user.id,
          reversalOfTransactionId: original.id,
        },
        select: TRANSACTION_LIST_SELECT,
      });

      const serializedReversal = serializeTransaction(reversal);

      await tx.transactionRevision.createMany({
        data: [
          {
            organizationId: ctx.organizationId,
            transactionId: original.id,
            action: "REVERSED",
            actorUserId: ctx.user.id,
            reason,
            afterJson: {
              reversalTransactionId: reversal.id,
              reversalType: oppositeType,
              amount: amountStr,
            },
          },
          {
            organizationId: ctx.organizationId,
            transactionId: reversal.id,
            action: "CREATED",
            actorUserId: ctx.user.id,
            reason,
            afterJson: {
              reversalOfTransactionId: original.id,
              type: oppositeType,
              amount: amountStr,
              status: "POSTED",
            },
          },
        ],
      });

      await writeAuditLog(tx, {
        organizationId: ctx.organizationId,
        actorType: "USER",
        actorUserId: ctx.user.id,
        action: "TRANSACTION_REVERSED",
        entityType: "CashTransaction",
        entityId: original.id,
        metadata: {
          originalTransactionId: original.id,
          reversalTransactionId: reversal.id,
          originalType: original.type,
          reversalType: oppositeType,
          amount: amountStr,
          reason,
        },
        requestId,
      });

      const balance = await getAccountBalance(tx, ctx.organizationId, original.accountId, {
        currency: ctx.organization.currency,
      });

      return {
        originalTransactionId: original.id,
        reason,
        reversalTransaction: serializedReversal,
        balance: {
          accountId: balance.accountId,
          amount: balance.amount,
          currency: balance.currency,
        },
      };
    });
  } catch (error) {
    if (isPrismaUniqueError(error)) {
      throw new AppError(
        ERROR_CODES.TRANSACTION_ALREADY_REVERSED,
        "Transaksi ini sudah pernah di-reverse sebelumnya."
      );
    }
    throw error;
  }
}

/**
 * Uploads an attachment (RECEIPT or ITEM) for a transaction.
 * Throws 503 STORAGE_NOT_CONFIGURED cleanly when S3/R2 env is unset.
 */
export async function createTransactionAttachment(
  ctx: TenantContext,
  transactionId: string,
  kind: "RECEIPT" | "ITEM",
  file: { name: string; type: string; size: number; arrayBuffer(): Promise<ArrayBuffer> },
  requestId?: string
) {
  assertValidUuid(transactionId, "transactionId");
  const validated = validateUploadFile(file, kind);

  const existingTx = await prisma.cashTransaction.findFirst({
    where: {
      id: transactionId,
      organizationId: ctx.organizationId,
    },
    select: { id: true },
  });
  if (!existingTx) {
    throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, "Transaksi tidak ditemukan.");
  }

  const storage = getStorageAdapter();
  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const processed = await compressImageUploadIfNeeded({
    bytes: rawBytes,
    mimeType: validated.mimeType,
    filename: validated.safeName,
    maxBytes: 300 * 1024,
    maxWidth: 1280,
  });
  const folder = kind === "RECEIPT" ? "receipts" : "items";
  const storageKey = buildOrgStorageKey(ctx.organizationId, folder, processed.filename);

  // Throws 503 STORAGE_NOT_CONFIGURED if object storage is not configured
  await storage.putObject({
    key: storageKey,
    body: processed.bytes,
    contentType: processed.mimeType,
    cacheControl: "private, max-age=86400, immutable",
  });

  const attachment = await prisma.$transaction(async (tx) => {
    const created = await tx.transactionAttachment.create({
      data: {
        organizationId: ctx.organizationId,
        transactionId: existingTx.id,
        kind,
        storageKey,
        originalName: processed.filename,
        mimeType: processed.mimeType,
        sizeBytes: processed.sizeBytes,
        uploadedByUserId: ctx.user.id,
      },
      select: {
        id: true,
        transactionId: true,
        kind: true,
        originalName: true,
        mimeType: true,
        sizeBytes: true,
        createdAt: true,
      },
    });

    await writeAuditLog(tx, {
      organizationId: ctx.organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: "TRANSACTION_ATTACHMENT_ADDED",
      entityType: "TransactionAttachment",
      entityId: created.id,
      metadata: {
        transactionId: created.transactionId,
        kind: created.kind,
        originalName: created.originalName,
        sizeBytes: created.sizeBytes,
      },
      requestId,
    });

    return created;
  });

  return {
    id: attachment.id,
    transactionId: attachment.transactionId,
    kind: attachment.kind,
    originalName: attachment.originalName,
    mimeType: attachment.mimeType,
    sizeBytes: attachment.sizeBytes,
    createdAt: attachment.createdAt.toISOString(),
  };
}

export async function getTransactionAttachmentObject(
  ctx: TenantContext,
  transactionId: string,
  attachmentId: string,
  options?: { ifNoneMatch?: string | null }
): Promise<BinaryAssetResult> {
  assertValidUuid(transactionId, "transactionId");
  assertValidUuid(attachmentId, "attachmentId");

  const attachment = await prisma.transactionAttachment.findFirst({
    where: {
      id: attachmentId,
      transactionId,
      organizationId: ctx.organizationId,
    },
    select: {
      id: true,
      storageKey: true,
      originalName: true,
      mimeType: true,
    },
  });

  if (!attachment) {
    throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, "Lampiran tidak ditemukan.");
  }

  const etag = buildStorageKeyEtag(attachment.storageKey);
  if (matchesIfNoneMatch(options?.ifNoneMatch, etag)) {
    return { notModified: true, etag };
  }

  const storage = getStorageAdapter();
  const obj = await storage.getObjectStream(attachment.storageKey);

  return {
    notModified: false,
    stream: obj.stream,
    contentType: obj.contentType || attachment.mimeType,
    contentLength: obj.contentLength,
    etag,
    filename: attachment.originalName,
  };
}

/**
 * Removes an attachment record (and best-effort deletes the object in storage).
 * NEVER deletes the parent CashTransaction!
 */
export async function deleteTransactionAttachment(
  ctx: TenantContext,
  transactionId: string,
  attachmentId: string,
  requestId?: string
) {
  assertValidUuid(transactionId, "transactionId");
  assertValidUuid(attachmentId, "attachmentId");

  const deleted = await prisma.$transaction(async (tx) => {
    const existing = await tx.transactionAttachment.findFirst({
      where: {
        id: attachmentId,
        transactionId,
        organizationId: ctx.organizationId,
      },
      select: {
        id: true,
        storageKey: true,
        originalName: true,
        kind: true,
      },
    });

    if (!existing) {
      throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, "Lampiran tidak ditemukan.");
    }

    await tx.transactionAttachment.delete({
      where: { id: existing.id },
    });

    await writeAuditLog(tx, {
      organizationId: ctx.organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: "TRANSACTION_ATTACHMENT_DELETED",
      entityType: "TransactionAttachment",
      entityId: existing.id,
      metadata: {
        transactionId,
        kind: existing.kind,
        originalName: existing.originalName,
      },
      requestId,
    });

    return existing;
  });

  try {
    const storage = getStorageAdapter();
    await storage.deleteObject(deleted.storageKey);
  } catch {
    // Storage cleanup is best-effort if provider is unconfigured
  }

  return { deleted: true, id: deleted.id };
}

/**
 * Permanently deletes a transaction along with its attachments and revisions,
 * unlinks any source draft, writes an audit log, and returns the reverted account balance.
 * Blocks deletion if another transaction reverses this one (FK safety).
 */
export async function deleteTransaction(
  ctx: TenantContext,
  transactionId: string,
  requestId?: string
) {
  assertValidUuid(transactionId, "transactionId");

  const result = await prisma.$transaction(async (tx) => {
    const existing = await tx.cashTransaction.findFirst({
      where: {
        id: transactionId,
        organizationId: ctx.organizationId,
      },
      include: {
        attachments: { select: { id: true, storageKey: true } },
        reversedBy: { select: { id: true } },
      },
    });

    if (!existing) {
      throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, "Transaksi tidak ditemukan.");
    }

    if (existing.reversedBy) {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        "Transaksi ini sudah memiliki transaksi reversal. Hapus transaksi reversal terlebih dahulu."
      );
    }

    await tx.transactionDraft.updateMany({
      where: {
        organizationId: ctx.organizationId,
        postedTransactionId: existing.id,
      },
      data: { postedTransactionId: null },
    });

    await tx.transactionAttachment.deleteMany({
      where: {
        organizationId: ctx.organizationId,
        transactionId: existing.id,
      },
    });

    await tx.transactionRevision.deleteMany({
      where: {
        organizationId: ctx.organizationId,
        transactionId: existing.id,
      },
    });

    await tx.cashTransaction.delete({
      where: { id: existing.id },
    });

    await writeAuditLog(tx, {
      organizationId: ctx.organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: "TRANSACTION_DELETED",
      entityType: "CashTransaction",
      entityId: existing.id,
      metadata: {
        accountId: existing.accountId,
        type: existing.type,
        amount: formatMoneyString(existing.amount.toString()),
        description: existing.description,
        status: existing.status,
        eventId: existing.eventId,
        occurredAt: existing.occurredAt.toISOString(),
      },
      requestId,
    });

    const balanceInfo = await getAccountBalance(
      tx,
      ctx.organizationId,
      existing.accountId,
      { currency: ctx.organization.currency }
    );

    return {
      deletedId: existing.id,
      accountId: existing.accountId,
      balance: {
        accountId: balanceInfo.accountId,
        amount: balanceInfo.amount,
        currency: balanceInfo.currency,
      },
      storageKeys: existing.attachments.map((a) => a.storageKey),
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
    accountId: result.accountId,
    balance: result.balance,
  };
}
