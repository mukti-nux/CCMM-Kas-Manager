import { createHash, randomBytes } from "crypto";
import type { MemberRole, MemberStatus } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { extractStorageKeyVersion } from "@/lib/storage";
import { writeAuditLog } from "@/modules/audit/audit-service";
import { getAuthProviderInfo } from "@/modules/auth/auth-adapter";
import { assertValidUuid, type TenantContext } from "@/modules/auth/tenant-guard";

const slugSchema = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9-]+$/, "Slug hanya boleh berisi huruf kecil, angka, dan tanda hubung.")
  .min(3)
  .max(60);

export const createOrganizationSchema = z.object({
  name: z.string().trim().min(2, "Nama organisasi minimal 2 karakter.").max(100),
  slug: slugSchema.optional(),
  currency: z.string().trim().toUpperCase().min(3).max(5).default("IDR"),
  timezone: z.string().trim().min(3).max(60).default("Asia/Jakarta"),
});

export const updateMemberSchema = z.object({
  role: z.enum(["OWNER", "ADMIN", "TREASURER", "VIEWER"]).optional(),
  status: z.enum(["ACTIVE", "INACTIVE", "INVITED"]).optional(),
  displayTitle: z.string().trim().max(100).nullable().optional(),
  division: z.string().trim().max(100).nullable().optional(),
});

export const createInvitationSchema = z.object({
  email: z.string().trim().toLowerCase().email("Format email tidak valid."),
  role: z.enum(["ADMIN", "TREASURER", "VIEWER"]),
});

export const updateSettingsSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  currency: z.string().trim().toUpperCase().min(3).max(5).optional(),
  timezone: z.string().trim().min(3).max(60).optional(),
  preferences: z
    .object({
      notificationEmail: z.string().email().optional().or(z.literal("")),
      whatsappAdminPhone: z.string().max(25).optional(),
      defaultCategoryRequired: z.boolean().optional(),
    })
    .optional(),
});

function toSlug(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48);
  const suffix = randomBytes(2).toString("hex");
  return `${base || "org"}-${suffix}`;
}

export async function listUserOrganizations(userId: string) {
  const memberships = await prisma.organizationMember.findMany({
    where: {
      userId,
      status: "ACTIVE",
    },
    orderBy: { createdAt: "asc" },
    select: {
      id: true,
      role: true,
      status: true,
      organization: {
        select: {
          id: true,
          name: true,
          slug: true,
          currency: true,
          timezone: true,
          createdAt: true,
        },
      },
    },
  });

  return memberships.map((m) => ({
    membershipId: m.id,
    role: m.role,
    status: m.status,
    id: m.organization.id,
    name: m.organization.name,
    slug: m.organization.slug,
    currency: m.organization.currency,
    timezone: m.organization.timezone,
    createdAt: m.organization.createdAt.toISOString(),
  }));
}

export async function createOrganization(
  userId: string,
  rawInput: unknown,
  requestId?: string
) {
  const input = createOrganizationSchema.parse(rawInput);
  const slug = input.slug ?? toSlug(input.name);

  const existing = await prisma.organization.findUnique({ where: { slug } });
  if (existing) {
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, "Slug organisasi sudah digunakan.");
  }

  const org = await prisma.$transaction(async (tx) => {
    const created = await tx.organization.create({
      data: {
        name: input.name,
        slug,
        currency: input.currency,
        timezone: input.timezone,
      },
    });

    await tx.organizationMember.create({
      data: {
        organizationId: created.id,
        userId,
        role: "OWNER",
        status: "ACTIVE",
      },
    });

    await tx.cashAccount.create({
      data: {
        organizationId: created.id,
        name: "Kas Utama",
        type: "CASH",
        openingBalance: "0.00",
        openingDate: new Date(),
        isActive: true,
      },
    });

    await tx.category.createMany({
      data: [
        { organizationId: created.id, name: "Iuran Anggota", type: "INCOME" },
        { organizationId: created.id, name: "Donasi & Sponsor", type: "INCOME" },
        { organizationId: created.id, name: "Operasional", type: "EXPENSE" },
        { organizationId: created.id, name: "Konsumsi & Acara", type: "EXPENSE" },
      ],
    });

    await writeAuditLog(tx, {
      organizationId: created.id,
      actorType: "USER",
      actorUserId: userId,
      action: "ORGANIZATION_CREATED",
      entityType: "Organization",
      entityId: created.id,
      metadata: {
        name: created.name,
        slug: created.slug,
        currency: created.currency,
        timezone: created.timezone,
      },
      requestId,
    });

    return created;
  });

  return {
    id: org.id,
    name: org.name,
    slug: org.slug,
    currency: org.currency,
    timezone: org.timezone,
    role: "OWNER" as MemberRole,
    createdAt: org.createdAt.toISOString(),
  };
}

export async function getOrganizationDetail(ctx: TenantContext) {
  const [memberCount, accountCount, categoryCount, txCount] = await Promise.all([
    prisma.organizationMember.count({
      where: { organizationId: ctx.organizationId, status: "ACTIVE" },
    }),
    prisma.cashAccount.count({
      where: { organizationId: ctx.organizationId, isActive: true },
    }),
    prisma.category.count({
      where: { organizationId: ctx.organizationId, isActive: true },
    }),
    prisma.cashTransaction.count({
      where: { organizationId: ctx.organizationId, status: "POSTED" },
    }),
  ]);

  return {
    id: ctx.organization.id,
    name: ctx.organization.name,
    slug: ctx.organization.slug,
    currency: ctx.organization.currency,
    timezone: ctx.organization.timezone,
    role: ctx.role,
    stats: {
      activeMembers: memberCount,
      activeAccounts: accountCount,
      activeCategories: categoryCount,
      postedTransactions: txCount,
    },
  };
}

export async function listMembers(ctx: TenantContext) {
  const [members, invitations] = await Promise.all([
    prisma.organizationMember.findMany({
      where: { organizationId: ctx.organizationId },
      orderBy: [{ role: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        userId: true,
        role: true,
        status: true,
        displayTitle: true,
        division: true,
        createdAt: true,
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            avatarStorageKey: true,
          },
        },
      },
    }),
    prisma.organizationInvitation.findMany({
      where: {
        organizationId: ctx.organizationId,
        acceptedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        email: true,
        role: true,
        expiresAt: true,
        createdAt: true,
        invitedBy: {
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
    members: members.map((m) => ({
      id: m.id,
      userId: m.userId,
      role: m.role,
      status: m.status,
      displayTitle: m.displayTitle,
      division: m.division,
      name: m.user.name,
      email: m.user.email,
      hasAvatar: Boolean(m.user.avatarStorageKey),
      joinedAt: m.createdAt.toISOString(),
    })),
    pendingInvitations: invitations.map((inv) => ({
      id: inv.id,
      email: inv.email,
      role: inv.role,
      expiresAt: inv.expiresAt.toISOString(),
      createdAt: inv.createdAt.toISOString(),
      invitedBy: inv.invitedBy,
    })),
  };
}

export async function updateMember(
  ctx: TenantContext,
  targetUserId: string,
  rawInput: unknown,
  requestId?: string
) {
  assertValidUuid(targetUserId, "userId");
  const input = updateMemberSchema.parse(rawInput);

  if (
    input.role === undefined &&
    input.status === undefined &&
    input.displayTitle === undefined &&
    input.division === undefined
  ) {
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, "Tidak ada perubahan yang dikirim.");
  }

  return prisma.$transaction(async (tx) => {
    const existing = await tx.organizationMember.findUnique({
      where: {
        organizationId_userId: {
          organizationId: ctx.organizationId,
          userId: targetUserId,
        },
      },
      include: {
        user: { select: { id: true, name: true, email: true } },
      },
    });

    if (!existing) {
      throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, "Anggota tidak ditemukan.");
    }

    const nextRole = (input.role ?? existing.role) as MemberRole;
    const nextStatus = (input.status ?? existing.status) as MemberStatus;

    // Prevent leaving the organization without an active OWNER
    if (existing.role === "OWNER" && (nextRole !== "OWNER" || nextStatus !== "ACTIVE")) {
      const otherActiveOwners = await tx.organizationMember.count({
        where: {
          organizationId: ctx.organizationId,
          role: "OWNER",
          status: "ACTIVE",
          userId: { not: targetUserId },
        },
      });
      if (otherActiveOwners === 0) {
        throw new AppError(
          ERROR_CODES.VALIDATION_ERROR,
          "Organisasi wajib memiliki minimal satu OWNER aktif."
        );
      }
    }

    const updated = await tx.organizationMember.update({
      where: { id: existing.id },
      data: {
        role: nextRole,
        status: nextStatus,
        ...(input.displayTitle !== undefined ? { displayTitle: input.displayTitle } : {}),
        ...(input.division !== undefined ? { division: input.division } : {}),
      },
      select: {
        id: true,
        userId: true,
        role: true,
        status: true,
        displayTitle: true,
        division: true,
        user: { select: { id: true, name: true, email: true } },
      },
    });

    await writeAuditLog(tx, {
      organizationId: ctx.organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: "MEMBER_UPDATED",
      entityType: "OrganizationMember",
      entityId: updated.id,
      metadata: {
        targetUserId: updated.userId,
        before: {
          role: existing.role,
          status: existing.status,
          displayTitle: existing.displayTitle,
          division: existing.division,
        },
        after: {
          role: updated.role,
          status: updated.status,
          displayTitle: updated.displayTitle,
          division: updated.division,
        },
      },
      requestId,
    });

    return {
      id: updated.id,
      userId: updated.userId,
      role: updated.role,
      status: updated.status,
      displayTitle: updated.displayTitle,
      division: updated.division,
      name: updated.user.name,
      email: updated.user.email,
    };
  });
}

export async function createInvitation(
  ctx: TenantContext,
  rawInput: unknown,
  requestId?: string
) {
  const input = createInvitationSchema.parse(rawInput);

  // Check if user is already an active member
  const existingMember = await prisma.organizationMember.findFirst({
    where: {
      organizationId: ctx.organizationId,
      user: { email: input.email },
      status: "ACTIVE",
    },
  });

  if (existingMember) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      "Pengguna dengan email tersebut sudah menjadi anggota aktif."
    );
  }

  const rawToken = randomBytes(24).toString("base64url");
  const tokenHash = createHash("sha256").update(rawToken).digest("hex");
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000); // 7 days

  const invitation = await prisma.$transaction(async (tx) => {
    const created = await tx.organizationInvitation.create({
      data: {
        organizationId: ctx.organizationId,
        email: input.email,
        role: input.role,
        tokenHash,
        expiresAt,
        invitedByUserId: ctx.user.id,
      },
      select: {
        id: true,
        email: true,
        role: true,
        expiresAt: true,
        createdAt: true,
      },
    });

    await writeAuditLog(tx, {
      organizationId: ctx.organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: "MEMBER_INVITED",
      entityType: "OrganizationInvitation",
      entityId: created.id,
      metadata: {
        email: created.email,
        role: created.role,
        expiresAt: created.expiresAt.toISOString(),
      },
      requestId,
    });

    return created;
  });

  return {
    id: invitation.id,
    email: invitation.email,
    role: invitation.role,
    expiresAt: invitation.expiresAt.toISOString(),
    createdAt: invitation.createdAt.toISOString(),
    // Token shown once to the inviting admin; only tokenHash is stored in DB.
    invitationTokenPreview: `${rawToken.slice(0, 6)}...${rawToken.slice(-4)}`,
    invitationNotice:
      "Undangan tercatat. Pengiriman email otomatis akan aktif setelah provider email dikonfigurasi.",
  };
}

export async function getOrganizationSettings(ctx: TenantContext) {
  const [settings, orgBranding] = await Promise.all([
    prisma.organizationSetting.findMany({
      where: { organizationId: ctx.organizationId },
      select: {
        key: true,
        value: true,
        updatedAt: true,
      },
    }),
    prisma.organization.findUnique({
      where: { id: ctx.organizationId },
      select: {
        logoStorageKey: true,
        faviconStorageKey: true,
      },
    }),
  ]);

  const preferences: Record<string, unknown> = {};
  for (const s of settings) {
    preferences[s.key] = s.value;
  }

  const hasLogo = Boolean(orgBranding?.logoStorageKey);
  const hasFavicon = Boolean(orgBranding?.faviconStorageKey);
  const logoVersion = extractStorageKeyVersion(orgBranding?.logoStorageKey);
  const faviconVersion = extractStorageKeyVersion(
    orgBranding?.faviconStorageKey ?? orgBranding?.logoStorageKey
  );
  const encodedSlug = encodeURIComponent(ctx.organization.slug);
  const extractFileName = (key?: string | null): string | null => {
    if (!key) return null;
    const base = key.split("/").pop() ?? "";
    const stripped = base.replace(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-/i,
      ""
    );
    return stripped || base || null;
  };

  return {
    organization: {
      id: ctx.organization.id,
      name: ctx.organization.name,
      slug: ctx.organization.slug,
      currency: ctx.organization.currency,
      timezone: ctx.organization.timezone,
      hasLogo,
      logoVersion,
      logoFileName: extractFileName(orgBranding?.logoStorageKey),
      logoUrl: hasLogo
        ? `/api/public/branding/logo?org=${encodedSlug}${logoVersion ? `&v=${logoVersion}` : ""}`
        : null,
      hasFavicon,
      faviconVersion,
      faviconFileName: extractFileName(orgBranding?.faviconStorageKey),
      faviconUrl:
        hasFavicon || hasLogo
          ? `/api/public/branding/favicon?org=${encodedSlug}${faviconVersion ? `&v=${faviconVersion}` : ""}`
          : null,
    },
    preferences,
    auth: getAuthProviderInfo(),
    roadmap: {
      whatsappEvolutionApi: "PLANNED_NEXT_WAVE",
      workflowBuilder: "PLANNED_NEXT_WAVE",
      csvImport: "PARTIAL_EXPORT_READY",
      clerkAuthMigration: "STAGE_2_READY",
    },
  };
}

export async function updateOrganizationSettings(
  ctx: TenantContext,
  rawInput: unknown,
  requestId?: string
) {
  const input = updateSettingsSchema.parse(rawInput);

  await prisma.$transaction(async (tx) => {
    if (
      input.name !== undefined ||
      input.currency !== undefined ||
      input.timezone !== undefined
    ) {
      await tx.organization.update({
        where: { id: ctx.organizationId },
        data: {
          ...(input.name !== undefined ? { name: input.name } : {}),
          ...(input.currency !== undefined ? { currency: input.currency } : {}),
          ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
        },
      });
    }

    if (input.preferences) {
      const entries = Object.entries(input.preferences).filter(([, v]) => v !== undefined);
      for (const [key, value] of entries) {
        await tx.organizationSetting.upsert({
          where: {
            organizationId_key: {
              organizationId: ctx.organizationId,
              key,
            },
          },
          update: { value: value as string | boolean },
          create: {
            organizationId: ctx.organizationId,
            key,
            value: value as string | boolean,
          },
        });
      }
    }

    await writeAuditLog(tx, {
      organizationId: ctx.organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: "SETTINGS_UPDATED",
      entityType: "Organization",
      entityId: ctx.organizationId,
      metadata: {
        name: input.name,
        currency: input.currency,
        timezone: input.timezone,
        updatedPreferenceKeys: input.preferences ? Object.keys(input.preferences) : [],
      },
      requestId,
    });
  });

  const updatedOrg = await prisma.organization.findUniqueOrThrow({
    where: { id: ctx.organizationId },
    select: {
      id: true,
      name: true,
      slug: true,
      currency: true,
      timezone: true,
    },
  });

  return getOrganizationSettings({
    ...ctx,
    organization: updatedOrg,
  });
}
