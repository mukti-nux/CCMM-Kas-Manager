import type { TransactionType } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { writeAuditLog } from "@/modules/audit/audit-service";
import { assertValidUuid, type TenantContext } from "@/modules/auth/tenant-guard";

export const createCategorySchema = z.object({
  name: z.string().trim().min(2, "Nama kategori minimal 2 karakter.").max(80),
  type: z.enum(["INCOME", "EXPENSE"]),
});

export const updateCategorySchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  isActive: z.boolean().optional(),
});

export async function listCategories(
  ctx: TenantContext,
  options: { type?: TransactionType; includeInactive?: boolean } = {}
) {
  const items = await prisma.category.findMany({
    where: {
      organizationId: ctx.organizationId,
      ...(options.type ? { type: options.type } : {}),
      ...(options.includeInactive === false ? { isActive: true } : {}),
    },
    orderBy: [{ type: "asc" }, { isActive: "desc" }, { name: "asc" }],
    select: {
      id: true,
      name: true,
      type: true,
      isActive: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  return {
    items: items.map((c) => ({
      id: c.id,
      name: c.name,
      type: c.type,
      isActive: c.isActive,
      createdAt: c.createdAt.toISOString(),
      updatedAt: c.updatedAt.toISOString(),
    })),
  };
}

export async function createCategory(
  ctx: TenantContext,
  rawInput: unknown,
  requestId?: string
) {
  const input = createCategorySchema.parse(rawInput);

  const category = await prisma.$transaction(async (tx) => {
    const created = await tx.category.create({
      data: {
        organizationId: ctx.organizationId,
        name: input.name,
        type: input.type,
        isActive: true,
      },
      select: {
        id: true,
        name: true,
        type: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    await writeAuditLog(tx, {
      organizationId: ctx.organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: "CATEGORY_CREATED",
      entityType: "Category",
      entityId: created.id,
      metadata: {
        name: created.name,
        type: created.type,
      },
      requestId,
    });

    return created;
  });

  return {
    id: category.id,
    name: category.name,
    type: category.type,
    isActive: category.isActive,
    createdAt: category.createdAt.toISOString(),
    updatedAt: category.updatedAt.toISOString(),
  };
}

export async function updateCategory(
  ctx: TenantContext,
  categoryId: string,
  rawInput: unknown,
  requestId?: string
) {
  assertValidUuid(categoryId, "categoryId");
  const input = updateCategorySchema.parse(rawInput);

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.category.findFirst({
      where: {
        id: categoryId,
        organizationId: ctx.organizationId,
      },
    });

    if (!existing) {
      throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, "Kategori tidak ditemukan.");
    }

    const saved = await tx.category.update({
      where: { id: existing.id },
      data: {
        ...(input.name !== undefined ? { name: input.name } : {}),
        ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      },
      select: {
        id: true,
        name: true,
        type: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    await writeAuditLog(tx, {
      organizationId: ctx.organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: input.isActive === false ? "CATEGORY_DEACTIVATED" : "CATEGORY_UPDATED",
      entityType: "Category",
      entityId: saved.id,
      metadata: {
        before: { name: existing.name, isActive: existing.isActive },
        after: { name: saved.name, isActive: saved.isActive },
      },
      requestId,
    });

    return saved;
  });

  return {
    id: updated.id,
    name: updated.name,
    type: updated.type,
    isActive: updated.isActive,
    createdAt: updated.createdAt.toISOString(),
    updatedAt: updated.updatedAt.toISOString(),
  };
}
