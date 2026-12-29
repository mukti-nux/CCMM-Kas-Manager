import { createHash } from "crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { formatMoneyString } from "@/lib/money";
import {
  buildStorageKeyEtag,
  matchesIfNoneMatch,
  type BinaryAssetResult,
} from "@/lib/binary-response";
import { extractStorageKeyVersion, getStorageAdapter } from "@/lib/storage";
import { writeAuditLog } from "@/modules/audit/audit-service";
import { assertValidUuid, type TenantContext } from "@/modules/auth/tenant-guard";
import { calculateEventTotals } from "@/modules/events/event-service";

export const SHARE_CODE_REGEX = /^[a-z0-9-]+$/;

export const shareCodeSchema = z
  .string()
  .trim()
  .toLowerCase()
  .min(4, "Kode share minimal 4 karakter.")
  .max(32, "Kode share maksimal 32 karakter.")
  .regex(
    SHARE_CODE_REGEX,
    "Kode share hanya boleh berisi huruf kecil, angka, dan tanda hubung (-)."
  )
  .refine(
    (code) => !code.startsWith("-") && !code.endsWith("-"),
    "Kode share tidak boleh diawali atau diakhiri tanda hubung (-)."
  );

export const createShareLinkSchema = z
  .object({
    title: z.string().trim().min(2, "Judul laporan minimal 2 karakter.").max(120),
    code: shareCodeSchema,
    scope: z.enum(["EVENT", "DATE_RANGE"]),
    eventId: z.string().uuid("eventId tidak valid.").nullable().optional(),
    fromDate: z.string().nullable().optional(),
    toDate: z.string().nullable().optional(),
    expiresAt: z.string().nullable().optional(),
  })
  .refine(
    (data) => (data.scope === "EVENT" ? Boolean(data.eventId) : true),
    {
      message: "eventId wajib dipilih untuk cakupan EVENT.",
      path: ["eventId"],
    }
  )
  .refine(
    (data) =>
      data.scope === "DATE_RANGE" ? Boolean(data.fromDate && data.toDate) : true,
    {
      message: "Tanggal mulai dan selesai wajib diisi untuk cakupan DATE_RANGE.",
      path: ["fromDate"],
    }
  );

export const updateShareLinkSchema = z.object({
  title: z.string().trim().min(2).max(120).optional(),
  isActive: z.boolean().optional(),
  expiresAt: z.string().nullable().optional(),
});

export function hashShareCode(code: string): string {
  return createHash("sha256")
    .update(code.trim().toLowerCase())
    .digest("hex");
}

export async function listShareLinks(ctx: TenantContext) {
  const links = await prisma.publicReportLink.findMany({
    where: { organizationId: ctx.organizationId },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      title: true,
      codeDisplay: true,
      scope: true,
      eventId: true,
      fromDate: true,
      toDate: true,
      isActive: true,
      expiresAt: true,
      revokedAt: true,
      createdAt: true,
      event: {
        select: { id: true, name: true, status: true },
      },
    },
  });

  return {
    items: links.map((l) => ({
      id: l.id,
      title: l.title,
      code: l.codeDisplay,
      scope: l.scope,
      eventId: l.eventId,
      event: l.event,
      fromDate: l.fromDate ? l.fromDate.toISOString() : null,
      toDate: l.toDate ? l.toDate.toISOString() : null,
      isActive: l.isActive,
      expiresAt: l.expiresAt ? l.expiresAt.toISOString() : null,
      revokedAt: l.revokedAt ? l.revokedAt.toISOString() : null,
      createdAt: l.createdAt.toISOString(),
    })),
  };
}

export async function createShareLink(
  ctx: TenantContext,
  rawInput: unknown,
  requestId?: string
) {
  const input = createShareLinkSchema.parse(rawInput);
  const codeHash = hashShareCode(input.code);

  const existingCode = await prisma.publicReportLink.findUnique({
    where: { codeHash },
    select: { id: true },
  });
  if (existingCode) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      "Kode share sudah digunakan. Silakan pilih kode lain."
    );
  }

  if (input.scope === "EVENT" && input.eventId) {
    const ev = await prisma.event.findFirst({
      where: {
        id: input.eventId,
        organizationId: ctx.organizationId,
      },
      select: { id: true },
    });
    if (!ev) {
      throw new AppError(
        ERROR_CODES.RESOURCE_NOT_FOUND,
        "Event tidak ditemukan pada organisasi ini."
      );
    }
  }

  const fromDate =
    input.scope === "DATE_RANGE" && input.fromDate
      ? new Date(`${input.fromDate.slice(0, 10)}T00:00:00.000Z`)
      : null;
  const toDate =
    input.scope === "DATE_RANGE" && input.toDate
      ? new Date(`${input.toDate.slice(0, 10)}T23:59:59.999Z`)
      : null;
  const expiresAt = input.expiresAt ? new Date(input.expiresAt) : null;

  const created = await prisma.$transaction(async (tx) => {
    const link = await tx.publicReportLink.create({
      data: {
        organizationId: ctx.organizationId,
        title: input.title,
        codeHash,
        codeDisplay: input.code,
        scope: input.scope,
        eventId: input.scope === "EVENT" ? input.eventId ?? null : null,
        fromDate,
        toDate,
        isActive: true,
        expiresAt,
        createdByUserId: ctx.user.id,
      },
      select: {
        id: true,
        title: true,
        codeDisplay: true,
        scope: true,
        eventId: true,
        fromDate: true,
        toDate: true,
        isActive: true,
        expiresAt: true,
        createdAt: true,
      },
    });

    await writeAuditLog(tx, {
      organizationId: ctx.organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: "SHARE_LINK_CREATED",
      entityType: "PublicReportLink",
      entityId: link.id,
      metadata: {
        title: link.title,
        code: link.codeDisplay,
        scope: link.scope,
        eventId: link.eventId,
      },
      requestId,
    });

    return link;
  });

  return {
    id: created.id,
    title: created.title,
    code: created.codeDisplay,
    scope: created.scope,
    eventId: created.eventId,
    fromDate: created.fromDate ? created.fromDate.toISOString() : null,
    toDate: created.toDate ? created.toDate.toISOString() : null,
    isActive: created.isActive,
    expiresAt: created.expiresAt ? created.expiresAt.toISOString() : null,
    createdAt: created.createdAt.toISOString(),
  };
}

export async function updateShareLink(
  ctx: TenantContext,
  linkId: string,
  rawInput: unknown,
  requestId?: string
) {
  assertValidUuid(linkId, "shareLinkId");
  const input = updateShareLinkSchema.parse(rawInput);

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.publicReportLink.findFirst({
      where: {
        id: linkId,
        organizationId: ctx.organizationId,
      },
    });

    if (!existing) {
      throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, "Link share tidak ditemukan.");
    }

    const nextIsActive = input.isActive ?? existing.isActive;
    const saved = await tx.publicReportLink.update({
      where: { id: existing.id },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        isActive: nextIsActive,
        revokedAt:
          input.isActive === false
            ? new Date()
            : input.isActive === true
              ? null
              : existing.revokedAt,
        ...(input.expiresAt !== undefined
          ? { expiresAt: input.expiresAt ? new Date(input.expiresAt) : null }
          : {}),
      },
    });

    await writeAuditLog(tx, {
      organizationId: ctx.organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: input.isActive === false ? "SHARE_LINK_REVOKED" : "SHARE_LINK_UPDATED",
      entityType: "PublicReportLink",
      entityId: saved.id,
      metadata: {
        code: saved.codeDisplay,
        isActive: saved.isActive,
        expiresAt: saved.expiresAt ? saved.expiresAt.toISOString() : null,
      },
      requestId,
    });

    return saved;
  });

  return {
    id: updated.id,
    title: updated.title,
    code: updated.codeDisplay,
    isActive: updated.isActive,
    expiresAt: updated.expiresAt ? updated.expiresAt.toISOString() : null,
    revokedAt: updated.revokedAt ? updated.revokedAt.toISOString() : null,
  };
}

/**
 * Strictly resolves an active, non-expired share link by custom code hash.
 * Throws 404 for unknown/revoked/expired codes without leaking tenant info.
 */
export async function resolveActivePublicShareLink(rawCode: string) {
  const parsed = shareCodeSchema.safeParse(rawCode);
  if (!parsed.success) {
    throw new AppError(
      ERROR_CODES.RESOURCE_NOT_FOUND,
      "Laporan publik tidak ditemukan atau sudah tidak aktif."
    );
  }

  const codeHash = hashShareCode(parsed.data);
  const link = await prisma.publicReportLink.findUnique({
    where: { codeHash },
    select: {
      id: true,
      organizationId: true,
      title: true,
      codeDisplay: true,
      scope: true,
      eventId: true,
      fromDate: true,
      toDate: true,
      isActive: true,
      expiresAt: true,
      organization: {
        select: {
          id: true,
          name: true,
          slug: true,
          currency: true,
          timezone: true,
          logoStorageKey: true,
        },
      },
      event: {
        select: {
          id: true,
          name: true,
          description: true,
          startDate: true,
          endDate: true,
          budget: true,
          status: true,
        },
      },
    },
  });

  if (!link || !link.isActive) {
    throw new AppError(
      ERROR_CODES.RESOURCE_NOT_FOUND,
      "Laporan publik tidak ditemukan atau sudah tidak aktif."
    );
  }

  if (link.expiresAt && link.expiresAt.getTime() <= Date.now()) {
    throw new AppError(
      ERROR_CODES.DRAFT_EXPIRED,
      "Tautan laporan publik ini sudah kedaluwarsa.",
      { status: 410 }
    );
  }

  return link;
}

function buildScopedTransactionWhere(
  link: Awaited<ReturnType<typeof resolveActivePublicShareLink>>
): Prisma.CashTransactionWhereInput {
  if (link.scope === "EVENT" && link.eventId) {
    return {
      organizationId: link.organizationId,
      eventId: link.eventId,
      status: "POSTED",
    };
  }

  return {
    organizationId: link.organizationId,
    status: "POSTED",
    ...(link.fromDate || link.toDate
      ? {
          occurredAt: {
            ...(link.fromDate ? { gte: link.fromDate } : {}),
            ...(link.toDate ? { lte: link.toDate } : {}),
          },
        }
      : {}),
  };
}

export async function getPublicShareReport(rawCode: string) {
  const link = await resolveActivePublicShareLink(rawCode);
  const where = buildScopedTransactionWhere(link);

  const transactions = await prisma.cashTransaction.findMany({
    where,
    orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }],
    select: {
      id: true,
      type: true,
      status: true,
      amount: true,
      quantity: true,
      unit: true,
      description: true,
      occurredAt: true,
      account: { select: { name: true, type: true } },
      category: { select: { name: true } },
      attachments: {
        orderBy: { createdAt: "asc" },
        select: {
          id: true,
          kind: true,
          originalName: true,
          mimeType: true,
          sizeBytes: true,
        },
      },
    },
  });

  const totals = calculateEventTotals(link.event?.budget, transactions);
  const logoVersion = extractStorageKeyVersion(link.organization.logoStorageKey);

  return {
    link: {
      title: link.title,
      code: link.codeDisplay,
      scope: link.scope,
      fromDate: link.fromDate ? link.fromDate.toISOString() : null,
      toDate: link.toDate ? link.toDate.toISOString() : null,
      expiresAt: link.expiresAt ? link.expiresAt.toISOString() : null,
    },
    organization: {
      name: link.organization.name,
      slug: link.organization.slug,
      currency: link.organization.currency,
      timezone: link.organization.timezone,
      hasLogo: Boolean(link.organization.logoStorageKey),
      logoUrl: link.organization.logoStorageKey
        ? `/api/public/branding/logo?org=${encodeURIComponent(link.organization.slug)}${logoVersion ? `&v=${logoVersion}` : ""}`
        : null,
    },
    event: link.event
      ? {
          id: link.event.id,
          name: link.event.name,
          description: link.event.description,
          startDate: link.event.startDate ? link.event.startDate.toISOString() : null,
          endDate: link.event.endDate ? link.event.endDate.toISOString() : null,
          status: link.event.status,
          budget: link.event.budget
            ? formatMoneyString(link.event.budget.toString())
            : null,
        }
      : null,
    summary: totals,
    items: transactions.map((t) => ({
      id: t.id,
      type: t.type,
      amount: formatMoneyString(t.amount.toString()),
      quantity: t.quantity ? t.quantity.toString() : null,
      unit: t.unit,
      description: t.description,
      occurredAt: t.occurredAt.toISOString(),
      accountName: t.account.name,
      categoryName: t.category?.name ?? null,
      attachments: t.attachments.map((a) => ({
        id: a.id,
        kind: a.kind,
        originalName: a.originalName,
        mimeType: a.mimeType,
        sizeBytes: a.sizeBytes,
        url: `/api/public/share/${encodeURIComponent(link.codeDisplay)}/attachments/${a.id}`,
      })),
    })),
  };
}

function escapeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (safe.includes(",") || safe.includes('"') || safe.includes("\n")) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export async function exportPublicShareCsv(rawCode: string): Promise<{
  filename: string;
  csv: string;
}> {
  const link = await resolveActivePublicShareLink(rawCode);
  const where = buildScopedTransactionWhere(link);

  const transactions = await prisma.cashTransaction.findMany({
    where,
    orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }],
    select: {
      type: true,
      status: true,
      amount: true,
      quantity: true,
      unit: true,
      description: true,
      occurredAt: true,
      account: { select: { name: true } },
      category: { select: { name: true } },
    },
  });

  const summary = calculateEventTotals(link.event?.budget, transactions);

  const headers = [
    "Tanggal",
    "Tipe",
    "Deskripsi",
    "Qty",
    "Satuan",
    "Nominal",
    "Sumber Dana",
    "Kategori",
  ];
  const lines = [headers.join(",")];

  for (const t of transactions) {
    lines.push(
      [
        t.occurredAt.toISOString(),
        t.type,
        t.description,
        t.quantity ? t.quantity.toString() : "",
        t.unit ?? "",
        formatMoneyString(t.amount.toString()),
        t.account.name,
        t.category?.name ?? "",
      ]
        .map((c) => escapeCsvCell(String(c)))
        .join(",")
    );
  }

  lines.push("");
  lines.push(`Total Pengeluaran,,,,,${summary.totalExpense},,`);
  if (summary.budget !== null) {
    lines.push(`Anggaran,,,,,${summary.budget},,`);
    lines.push(`Sisa Anggaran,,,,,${summary.budgetRemaining ?? "0.00"},,`);
  }

  return {
    filename: `laporan-${link.codeDisplay}.csv`,
    csv: lines.join("\n"),
  };
}

export async function getPublicShareAttachment(
  rawCode: string,
  attachmentId: string,
  options?: { ifNoneMatch?: string | null }
): Promise<BinaryAssetResult> {
  assertValidUuid(attachmentId, "attachmentId");
  const link = await resolveActivePublicShareLink(rawCode);
  const scopedTxWhere = buildScopedTransactionWhere(link);

  // Strictly scope attachment to this link's org AND Event/date-range scope!
  const attachment = await prisma.transactionAttachment.findFirst({
    where: {
      id: attachmentId,
      organizationId: link.organizationId,
      transaction: scopedTxWhere,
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
  const file = await storage.getObjectStream(attachment.storageKey);

  return {
    notModified: false,
    stream: file.stream,
    contentType: file.contentType || attachment.mimeType,
    contentLength: file.contentLength,
    etag,
    filename: attachment.originalName,
  };
}
