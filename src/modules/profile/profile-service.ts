import { z } from "zod";
import { prisma } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";
import {
  buildStorageKeyEtag,
  matchesIfNoneMatch,
  type BinaryAssetResult,
} from "@/lib/binary-response";
import {
  buildOrgStorageKey,
  buildUserAvatarStorageKey,
  extractStorageKeyVersion,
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

  const avatarVersion = extractStorageKeyVersion(user.avatarStorageKey);

  return {
    id: user.id,
    email: user.email,
    name: user.name,
    phone: user.phone,
    jobTitle: user.jobTitle,
    bio: user.bio,
    hasAvatar: Boolean(user.avatarStorageKey),
    avatarFileName: extractFileNameFromStorageKey(user.avatarStorageKey),
    avatarVersion,
    avatarUrl: user.avatarStorageKey
      ? `/api/v1/me/avatar${avatarVersion ? `?v=${avatarVersion}` : ""}`
      : null,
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
    maxBytes: 60 * 1024,
    maxWidth: 256,
  });
  const key = buildUserAvatarStorageKey(userId, processed.filename);

  // Throws 503 STORAGE_NOT_CONFIGURED cleanly when S3/R2 env is unset
  await storage.putObject({
    key,
    body: processed.bytes,
    contentType: processed.mimeType,
    cacheControl: "private, max-age=86400",
  });

  await prisma.user.update({
    where: { id: userId },
    data: { avatarStorageKey: key },
  });

  const avatarVersion = extractStorageKeyVersion(key);

  return {
    avatarUrl: `/api/v1/me/avatar${avatarVersion ? `?v=${avatarVersion}` : ""}`,
    avatarVersion,
    sizeBytes: processed.sizeBytes,
    mimeType: processed.mimeType,
  };
}

export async function getUserAvatarObject(
  userId: string,
  options?: { ifNoneMatch?: string | null }
): Promise<BinaryAssetResult> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { avatarStorageKey: true },
  });

  if (!user?.avatarStorageKey) {
    throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, "Foto profil belum diunggah.");
  }

  const etag = buildStorageKeyEtag(user.avatarStorageKey);
  if (matchesIfNoneMatch(options?.ifNoneMatch, etag)) {
    return { notModified: true, etag };
  }

  const storage = getStorageAdapter();
  const obj = await storage.getObjectStream(user.avatarStorageKey);
  return {
    notModified: false,
    stream: obj.stream,
    contentType: obj.contentType,
    contentLength: obj.contentLength,
    etag,
  };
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
  const bounds =
    assetKind === "favicon"
      ? { maxBytes: 20 * 1024, maxWidth: 128 }
      : { maxBytes: 45 * 1024, maxWidth: 512 };
  const processed = await compressImageUploadIfNeeded({
    bytes: rawBytes,
    mimeType: validated.mimeType,
    filename: validated.safeName,
    maxBytes: bounds.maxBytes,
    maxWidth: bounds.maxWidth,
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
    cacheControl: "public, max-age=31536000, immutable",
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

  const version = extractStorageKeyVersion(key);

  return {
    assetKind,
    url: `/api/public/branding/${assetKind}?org=${encodeURIComponent(ctx.organization.slug)}${version ? `&v=${version}` : ""}`,
    version,
    mimeType: processed.mimeType,
    sizeBytes: processed.sizeBytes,
  };
}

export async function getPublicOrgBrandingAsset(
  orgSlug: string,
  assetKind: "logo" | "favicon",
  options?: { ifNoneMatch?: string | null }
): Promise<BinaryAssetResult> {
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

  const etag = buildStorageKeyEtag(storageKey);
  if (matchesIfNoneMatch(options?.ifNoneMatch, etag)) {
    return { notModified: true, etag };
  }

  const storage = getStorageAdapter();
  const obj = await storage.getObjectStream(storageKey);
  return {
    notModified: false,
    stream: obj.stream,
    contentType: obj.contentType,
    contentLength: obj.contentLength,
    etag,
  };
}
