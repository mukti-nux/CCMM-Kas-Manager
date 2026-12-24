import { z } from "zod";
import { prisma } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";
import {
  buildOrgStorageKey,
  buildUserAvatarStorageKey,
  getStorageAdapter,
  validateUploadFile,
} from "@/lib/storage";
import { compressImageUploadIfNeeded } from "@/lib/image-compress";
import { writeAuditLog } from "@/modules/audit/audit-service";
import type { TenantContext } from "@/modules/auth/tenant-guard";

export const updateUserProfileSchema = z.object({
  name: z.string().trim().min(2, "Nama minimal 2 karakter.").max(100).optional(),
  phone: z.string().trim().max(30).nullable().optional(),
  jobTitle: z.string().trim().max(100).nullable().optional(),
  bio: z.string().trim().max(500).nullable().optional(),
});

function extractFileNameFromStorageKey(key?: string | null): string | null {
  if (!key) return null;
  const base = key.split("/").pop() ?? "";
  const stripped = base.replace(
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-/i,
    ""
  );
  return stripped || base || null;
}

export async function getUserProfile(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      email: true,
      name: true,
      phone: true,
      jobTitle: true,
      bio: true,
      avatarStorageKey: true,
      clerkUserId: true,
      createdAt: true,
      updatedAt: true,
    },
  });

  if (!user) {
    throw new AppError(ERROR_CODES.UNAUTHENTICATED, "Akun pengguna tidak ditemukan.");
  }

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone,
    jobTitle: user.jobTitle,
    bio: user.bio,
    hasAvatar: Boolean(user.avatarStorageKey),
    avatarFileName: extractFileNameFromStorageKey(user.avatarStorageKey),
    avatarUrl: user.avatarStorageKey ? "/api/v1/me/avatar" : null,
    clerkUserId: user.clerkUserId,
    createdAt: user.createdAt.toISOString(),
    updatedAt: user.updatedAt.toISOString(),
  };
}

export async function updateUserProfile(userId: string, rawInput: unknown) {
  const input = updateUserProfileSchema.parse(rawInput);

  await prisma.user.update({
    where: { id: userId },
    data: {
      ...(input.name !== undefined ? { name: input.name } : {}),
      ...(input.phone !== undefined ? { phone: input.phone } : {}),
      ...(input.jobTitle !== undefined ? { jobTitle: input.jobTitle } : {}),
      ...(input.bio !== undefined ? { bio: input.bio } : {}),
    },
  });

  return getUserProfile(userId);
}

export async function uploadUserAvatar(
  userId: string,
  file: { name: string; type: string; size: number; arrayBuffer(): Promise<ArrayBuffer> }
) {
  const validated = validateUploadFile(file, "IMAGE");
  const storage = getStorageAdapter();
  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const processed = await compressImageUploadIfNeeded({
    bytes: rawBytes,
    mimeType: validated.mimeType,
    filename: validated.safeName,
  });
  const key = buildUserAvatarStorageKey(userId, processed.filename);

  // Throws 503 STORAGE_NOT_CONFIGURED cleanly when S3/R2 env is unset
  await storage.putObject({
    key,
    body: processed.bytes,
    contentType: processed.mimeType,
  });

  await prisma.user.update({
    where: { id: userId },
    data: { avatarStorageKey: key },
  });

  return {
    avatarUrl: "/api/v1/me/avatar",
    sizeBytes: processed.sizeBytes,
    mimeType: processed.mimeType,
  };
}

export async function getUserAvatarObject(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { avatarStorageKey: true },
  });

  if (!user?.avatarStorageKey) {
    throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, "Foto profil belum diunggah.");
  }

  const storage = getStorageAdapter();
  return storage.getObject(user.avatarStorageKey);
}

export async function uploadOrgBrandingAsset(
  ctx: TenantContext,
  assetKind: "logo" | "favicon",
  file: { name: string; type: string; size: number; arrayBuffer(): Promise<ArrayBuffer> },
  requestId?: string
) {
  const validated = validateUploadFile(file, "IMAGE");
  const storage = getStorageAdapter();
  const rawBytes = new Uint8Array(await file.arrayBuffer());
  const processed = await compressImageUploadIfNeeded({
    bytes: rawBytes,
    mimeType: validated.mimeType,
    filename: validated.safeName,
  });
  const key = buildOrgStorageKey(
    ctx.organizationId,
    "branding",
    `${assetKind}-${processed.filename}`
  );

  // Throws 503 STORAGE_NOT_CONFIGURED cleanly when S3/R2 env is unset
  await storage.putObject({
    key,
    body: processed.bytes,
    contentType: processed.mimeType,
  });

  await prisma.$transaction(async (tx) => {
    await tx.organization.update({
      where: { id: ctx.organizationId },
      data:
        assetKind === "logo"
          ? { logoStorageKey: key }
          : { faviconStorageKey: key },
    });

    await writeAuditLog(tx, {
      organizationId: ctx.organizationId,
      actorType: "USER",
      actorUserId: ctx.user.id,
      action: assetKind === "logo" ? "BRANDING_LOGO_UPDATED" : "BRANDING_FAVICON_UPDATED",
      entityType: "Organization",
      entityId: ctx.organizationId,
      metadata: {
        assetKind,
        mimeType: processed.mimeType,
        sizeBytes: processed.sizeBytes,
      },
      requestId,
    });
  });

  return {
    assetKind,
    url: `/api/public/branding/${assetKind}?org=${encodeURIComponent(ctx.organization.slug)}`,
    mimeType: processed.mimeType,
    sizeBytes: processed.sizeBytes,
  };
}

export async function getPublicOrgBrandingAsset(
  orgSlug: string,
  assetKind: "logo" | "favicon"
) {
  const org = await prisma.organization.findUnique({
    where: { slug: orgSlug.trim().toLowerCase() },
    select: {
      logoStorageKey: true,
      faviconStorageKey: true,
    },
  });

  if (!org) {
    throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, "Organisasi tidak ditemukan.");
  }

  // Favicon falls back automatically to logo if unset
  const storageKey =
    assetKind === "favicon"
      ? org.faviconStorageKey ?? org.logoStorageKey
      : org.logoStorageKey;

  if (!storageKey) {
    throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, "Aset branding belum tersedia.");
  }

  const storage = getStorageAdapter();
  return storage.getObject(storageKey);
}
