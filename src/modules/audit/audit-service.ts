import type { AuditActorType, Prisma, PrismaClient } from "@prisma/client";
import { prisma } from "@/lib/db";
import type { TenantContext } from "@/modules/auth/tenant-guard";

type DbClient = PrismaClient | Prisma.TransactionClient;

const SENSITIVE_KEY_PATTERN =
  /password|secret|token|apikey|api_key|authorization|cookie|hash|credential/i;

/**
 * Recursively strips/redacts sensitive keys before persisting AuditLog metadata.
 */
export function redactAuditMetadata(value: unknown): Prisma.InputJsonValue | undefined {
  if (value === undefined || value === null) {
    return undefined;
  }

  if (Array.isArray(value)) {
    return value.map((item) => {
      const redacted = redactAuditMetadata(item);
      return redacted === undefined ? null : redacted;
    });
  }

  if (typeof value === "object") {
    const result: Record<string, Prisma.InputJsonValue | null> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY_PATTERN.test(key)) {
        result[key] = "[REDACTED]";
      } else if (val instanceof Date) {
        result[key] = val.toISOString();
      } else if (val !== undefined) {
        const redacted = redactAuditMetadata(val);
        result[key] = redacted === undefined ? null : redacted;
      }
    }
    return result;
  }

  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }

  return String(value);
}

export interface WriteAuditLogInput {
  organizationId: string;
  actorType: AuditActorType;
  actorUserId?: string | null;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
  requestId?: string;
}

/**
 * Writes an AuditLog entry inside the caller's Prisma transaction client for atomicity.
 */
export async function writeAuditLog(tx: DbClient, input: WriteAuditLogInput) {
  const safeMetadata = redactAuditMetadata(input.metadata);
  return tx.auditLog.create({
    data: {
      organizationId: input.organizationId,
      actorType: input.actorType,
      actorUserId: input.actorUserId ?? null,
      action: input.action,
      entityType: input.entityType,
      entityId: input.entityId,
      ...(safeMetadata !== undefined ? { metadata: safeMetadata } : {}),
      requestId: input.requestId ?? null,
    },
  });
}

export interface ListAuditLogsQuery {
  page?: number;
  limit?: number;
  action?: string;
  entityType?: string;
  search?: string;
}

export async function listAuditLogs(ctx: TenantContext, query: ListAuditLogsQuery = {}) {
  const page = Math.max(1, query.page ?? 1);
  const limit = Math.min(100, Math.max(1, query.limit ?? 25));
  const skip = (page - 1) * limit;

  const where: Prisma.AuditLogWhereInput = {
    organizationId: ctx.organizationId,
    ...(query.action ? { action: query.action } : {}),
    ...(query.entityType ? { entityType: query.entityType } : {}),
    ...(query.search
      ? {
          OR: [
            { action: { contains: query.search, mode: "insensitive" } },
            { entityType: { contains: query.search, mode: "insensitive" } },
            { entityId: { contains: query.search, mode: "insensitive" } },
          ],
        }
      : {}),
  };

  const [total, logs] = await Promise.all([
    prisma.auditLog.count({ where }),
    prisma.auditLog.findMany({
      where,
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
      select: {
        id: true,
        organizationId: true,
        actorType: true,
        actorUserId: true,
        action: true,
        entityType: true,
        entityId: true,
        metadata: true,
        requestId: true,
        createdAt: true,
        actor: {
          select: {
            id: true,
            name: true,
            email: true,
          },
        },
      },
    }),
  ]);

  return {
    items: logs.map((log) => ({
      id: log.id,
      actorType: log.actorType,
      actorUserId: log.actorUserId,
      actor: log.actor,
      action: log.action,
      entityType: log.entityType,
      entityId: log.entityId,
      metadata: log.metadata,
      requestId: log.requestId,
      createdAt: log.createdAt.toISOString(),
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.max(1, Math.ceil(total / limit)),
    },
  };
}
