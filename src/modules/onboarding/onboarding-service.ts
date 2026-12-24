import { createHash, randomBytes } from "crypto";
import type { MemberRole } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { writeAuditLog } from "@/modules/audit/audit-service";
import type { TenantContext } from "@/modules/auth/tenant-guard";

const JOIN_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // avoids confusing 0/O/1/I

export const joinCodeInputSchema = z
  .string()
  .trim()
  .toUpperCase()
  .min(4, "Kode gabung minimal 4 karakter.")
  .max(24, "Kode gabung maksimal 24 karakter.")
  .regex(/^[A-Z0-9-]+$/, "Kode gabung hanya boleh berisi huruf, angka, dan tanda hubung (-).");

export const submitJoinRequestSchema = z.object({
  joinCode: joinCodeInputSchema,
  note: z.string().trim().max(300).optional(),
});

export const toggleJoinCodeSchema = z.object({
  joinEnabled: z.boolean(),
});

export const approveJoinRequestSchema = z.object({
  role: z.enum(["ADMIN", "TREASURER", "VIEWER"]).default("VIEWER"),
  displayTitle: z.string().trim().max(100).nullable().optional(),
  division: z.string().trim().max(100).nullable().optional(),
});

export const rejectJoinRequestSchema = z.object({
  reason: z.string().trim().max(300).optional(),
});

export function normalizeJoinCode(code: string): string {
  return code.trim().toUpperCase();
}

export function hashJoinCode(code: string): string {
  return createHash("sha256").update(normalizeJoinCode(code)).digest("hex");
}

export function generateJoinCode(prefix = "CCMM"): string {
  const cleanPrefix =
    prefix
      .toUpperCase()
      .replace(/[^A-Z0-9]/g, "")
      .slice(0, 4) || "CCMM";
  const bytes = randomBytes(6);
  let suffix = "";
  for (let i = 0; i < 6; i++) {
    suffix += JOIN_CODE_ALPHABET[bytes[i] % JOIN_CODE_ALPHABET.length];
  }
  return `${cleanPrefix}-${suffix}`;
}

function assertCanManageJoin(role: MemberRole) {
  if (role !== "OWNER" && role !== "ADMIN") {
    throw new AppError(
      ERROR_CODES.INSUFFICIENT_PERMISSION,
      "Hanya OWNER atau ADMIN yang dapat mengelola kode gabung dan persetujuan anggota."
    );
  }
}

export async function getOrInitJoinCode(ctx: TenantContext) {
  assertCanManageJoin(ctx.role);

  const org = await prisma.organization.findUnique({
    where: { id: ctx.organizationId },
    select: {
      id: true,
      name: true,
      slug: true,
      joinCodeHash: true,
      joinCodeDisplay: true,
      joinEnabled: true,
    },
  });

  if (!org) {
    throw new AppError(ERROR_CODES.ORGANIZATION_NOT_FOUND, "Organisasi tidak ditemukan.");
  }

  if (org.joinCodeHash && org.joinCodeDisplay) {
    return {
      joinCode: org.joinCodeDisplay,
      joinEnabled: org.joinEnabled,
    };
  }

  const freshCode = generateJoinCode(org.slug);
  const updated = await prisma.organization.update({
    where: { id: ctx.organizationId },
    data: {
      joinCodeHash: hashJoinCode(freshCode),
      joinCodeDisplay: freshCode,
    },
    select: { joinCodeDisplay: true, joinEnabled: true },
  });

  return {
    joinCode: updated.joinCodeDisplay ?? freshCode,
    joinEnabled: updated.joinEnabled,
  };
}

export async function regenerateJoinCode(ctx: TenantContext, requestId?: string) {
  assertCanManageJoin(ctx.role);

  const freshCode = generateJoinCode(ctx.organization.slug);
  const freshHash = hashJoinCode(freshCode);

  const updated = await prisma.$transaction(async (tx) => {
    const org = await tx.organization.update({
      where: { id: ctx.organizationId },
      data: {
        joinCodeHash: freshHash,
        joinCodeDisplay: freshCode,
      },
      select: { joinCodeDisplay: true, joinEnabled: true },
    });

    await writeAuditLog(tx, {
      organizationId: ctx.organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: "JOIN_CODE_REGENERATED",
      entityType: "Organization",
      entityId: ctx.organizationId,
      metadata: { joinCodeDisplay: freshCode },
      requestId,
    });

    return org;
  });

  return {
    joinCode: updated.joinCodeDisplay ?? freshCode,
    joinEnabled: updated.joinEnabled,
  };
}

export async function setJoinCodeEnabled(
  ctx: TenantContext,
  rawInput: unknown,
  requestId?: string
) {
  assertCanManageJoin(ctx.role);
  const input = toggleJoinCodeSchema.parse(rawInput);

  const updated = await prisma.$transaction(async (tx) => {
    const org = await tx.organization.update({
      where: { id: ctx.organizationId },
      data: { joinEnabled: input.joinEnabled },
      select: { joinCodeDisplay: true, joinEnabled: true },
    });

    await writeAuditLog(tx, {
      organizationId: ctx.organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: "JOIN_CODE_TOGGLED",
      entityType: "Organization",
      entityId: ctx.organizationId,
      metadata: { joinEnabled: input.joinEnabled },
      requestId,
    });

    return org;
  });

  return {
    joinCode: updated.joinCodeDisplay,
    joinEnabled: updated.joinEnabled,
  };
}

export async function submitJoinRequest(userId: string, rawInput: unknown) {
  const input = submitJoinRequestSchema.parse(rawInput);
  const codeHash = hashJoinCode(input.joinCode);

  const org = await prisma.organization.findUnique({
    where: { joinCodeHash: codeHash },
    select: {
      id: true,
      name: true,
      slug: true,
      joinEnabled: true,
    },
  });

  if (!org || !org.joinEnabled) {
    throw new AppError(
      ERROR_CODES.RESOURCE_NOT_FOUND,
      "Kode gabung tidak ditemukan atau sedang dinonaktifkan oleh admin organisasi."
    );
  }

  const existingMember = await prisma.organizationMember.findUnique({
    where: {
      organizationId_userId: {
        organizationId: org.id,
        userId,
      },
    },
    select: { status: true },
  });

  if (existingMember?.status === "ACTIVE") {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      `Anda sudah menjadi anggota aktif di ${org.name}.`
    );
  }

  const existingPending = await prisma.organizationJoinRequest.findFirst({
    where: {
      organizationId: org.id,
      userId,
      status: "PENDING",
    },
    select: { id: true },
  });

  if (existingPending) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      `Pengajuan Anda ke ${org.name} masih menunggu persetujuan OWNER/ADMIN.`
    );
  }

  const created = await prisma.organizationJoinRequest.create({
    data: {
      organizationId: org.id,
      userId,
      status: "PENDING",
      note: input.note || null,
    },
    select: {
      id: true,
      status: true,
      note: true,
      createdAt: true,
      organization: {
        select: { id: true, name: true, slug: true },
      },
    },
  });

  return {
    id: created.id,
    status: created.status,
    note: created.note,
    createdAt: created.createdAt.toISOString(),
    organization: created.organization,
  };
}

export async function listMyJoinRequests(userId: string) {
  const rows = await prisma.organizationJoinRequest.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    take: 20,
    select: {
      id: true,
      status: true,
      note: true,
      assignedRole: true,
      assignedTitle: true,
      rejectReason: true,
      reviewedAt: true,
      createdAt: true,
      organization: {
        select: { id: true, name: true, slug: true },
      },
    },
  });

  return rows.map((r) => ({
    id: r.id,
    status: r.status,
    note: r.note,
    assignedRole: r.assignedRole,
    assignedTitle: r.assignedTitle,
    rejectReason: r.rejectReason,
    reviewedAt: r.reviewedAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
    organization: r.organization,
  }));
}

export async function cancelMyJoinRequest(userId: string, requestId: string) {
  const existing = await prisma.organizationJoinRequest.findFirst({
    where: { id: requestId, userId },
    select: { id: true, status: true },
  });

  if (!existing) {
    throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, "Pengajuan tidak ditemukan.");
  }
  if (existing.status !== "PENDING") {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      "Hanya pengajuan berstatus PENDING yang dapat dibatalkan."
    );
  }

  await prisma.organizationJoinRequest.update({
    where: { id: requestId },
    data: { status: "CANCELLED" },
  });

  return { id: requestId, status: "CANCELLED" };
}

export async function listOrgJoinRequests(ctx: TenantContext) {
  assertCanManageJoin(ctx.role);

  const rows = await prisma.organizationJoinRequest.findMany({
    where: { organizationId: ctx.organizationId },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
    take: 50,
    select: {
      id: true,
      status: true,
      note: true,
      assignedRole: true,
      assignedTitle: true,
      rejectReason: true,
      reviewedAt: true,
      createdAt: true,
      user: {
        select: {
          id: true,
          name: true,
          email: true,
          phone: true,
          jobTitle: true,
        },
      },
      reviewedBy: {
        select: { id: true, name: true, email: true },
      },
    },
  });

  return rows.map((r) => ({
    id: r.id,
    status: r.status,
    note: r.note,
    assignedRole: r.assignedRole,
    assignedTitle: r.assignedTitle,
    rejectReason: r.rejectReason,
    reviewedAt: r.reviewedAt?.toISOString() ?? null,
    createdAt: r.createdAt.toISOString(),
    user: r.user,
    reviewedBy: r.reviewedBy,
  }));
}

export async function approveJoinRequest(
  ctx: TenantContext,
  joinRequestId: string,
  rawInput: unknown,
  requestId?: string
) {
  assertCanManageJoin(ctx.role);
  const input = approveJoinRequestSchema.parse(rawInput);

  return prisma.$transaction(async (tx) => {
    const req = await tx.organizationJoinRequest.findFirst({
      where: {
        id: joinRequestId,
        organizationId: ctx.organizationId,
      },
      select: {
        id: true,
        userId: true,
        status: true,
        user: { select: { name: true, email: true } },
      },
    });

    if (!req) {
      throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, "Pengajuan tidak ditemukan.");
    }
    if (req.status !== "PENDING") {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        "Pengajuan ini sudah diproses sebelumnya."
      );
    }

    const member = await tx.organizationMember.upsert({
      where: {
        organizationId_userId: {
          organizationId: ctx.organizationId,
          userId: req.userId,
        },
      },
      update: {
        role: input.role,
        status: "ACTIVE",
        displayTitle: input.displayTitle ?? null,
        division: input.division ?? null,
      },
      create: {
        organizationId: ctx.organizationId,
        userId: req.userId,
        role: input.role,
        status: "ACTIVE",
        displayTitle: input.displayTitle ?? null,
        division: input.division ?? null,
      },
      select: {
        id: true,
        userId: true,
        role: true,
        status: true,
        displayTitle: true,
        division: true,
      },
    });

    const updated = await tx.organizationJoinRequest.update({
      where: { id: req.id },
      data: {
        status: "APPROVED",
        assignedRole: input.role,
        assignedTitle: input.displayTitle ?? null,
        reviewedByUserId: ctx.user.id,
        reviewedAt: new Date(),
      },
      select: { id: true, status: true, assignedRole: true, assignedTitle: true },
    });

    await writeAuditLog(tx, {
      organizationId: ctx.organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: "JOIN_REQUEST_APPROVED",
      entityType: "OrganizationJoinRequest",
      entityId: req.id,
      metadata: {
        targetUserId: req.userId,
        targetEmail: req.user.email,
        assignedRole: input.role,
        assignedTitle: input.displayTitle ?? null,
      },
      requestId,
    });

    return { request: updated, member };
  });
}

export async function rejectJoinRequest(
  ctx: TenantContext,
  joinRequestId: string,
  rawInput: unknown,
  requestId?: string
) {
  assertCanManageJoin(ctx.role);
  const input = rejectJoinRequestSchema.parse(rawInput);

  return prisma.$transaction(async (tx) => {
    const req = await tx.organizationJoinRequest.findFirst({
      where: {
        id: joinRequestId,
        organizationId: ctx.organizationId,
      },
      select: {
        id: true,
        userId: true,
        status: true,
        user: { select: { email: true } },
      },
    });

    if (!req) {
      throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, "Pengajuan tidak ditemukan.");
    }
    if (req.status !== "PENDING") {
      throw new AppError(
        ERROR_CODES.VALIDATION_ERROR,
        "Pengajuan ini sudah diproses sebelumnya."
      );
    }

    const updated = await tx.organizationJoinRequest.update({
      where: { id: req.id },
      data: {
        status: "REJECTED",
        rejectReason: input.reason || null,
        reviewedByUserId: ctx.user.id,
        reviewedAt: new Date(),
      },
      select: { id: true, status: true, rejectReason: true },
    });

    await writeAuditLog(tx, {
      organizationId: ctx.organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: "JOIN_REQUEST_REJECTED",
      entityType: "OrganizationJoinRequest",
      entityId: req.id,
      metadata: {
        targetUserId: req.userId,
        targetEmail: req.user.email,
        reason: input.reason || null,
      },
      requestId,
    });

    return updated;
  });
}
