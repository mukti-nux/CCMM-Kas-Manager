import { createHash, randomUUID } from "crypto";
import {
  DeleteObjectCommand,
  DeleteObjectsCommand,
  GetObjectCommand,
  ListObjectsV2Command,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { AppError, ERROR_CODES } from "./errors";

export const MAX_UPLOAD_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export const IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
]);

export const RECEIPT_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]);

export type UploadValidationKind = "IMAGE" | "ITEM" | "RECEIPT";

export interface StorageConfig {
  endpoint: string;
  region: string;
  accessKeyId: string;
  secretAccessKey: string;
  bucketName: string;
  forcePathStyle: boolean;
}

export interface StorageObjectResult {
  body: Uint8Array;
  contentType: string;
  contentLength?: number;
  etag?: string;
}

export interface StorageObjectStreamResult {
  stream: ReadableStream<Uint8Array>;
  contentType: string;
  contentLength?: number;
  etag?: string;
}

/**
 * Provider-agnostic S3-compatible object storage adapter interface.
 * Compatible with Cloudflare R2, Neon Object Storage, AWS S3, MinIO, etc.
 */
export interface ObjectStorageAdapter {
  readonly isConfigured: boolean;
  putObject(params: {
    key: string;
    body: Uint8Array;
    contentType: string;
    cacheControl?: string;
  }): Promise<{ key: string }>;
  getObject(key: string): Promise<StorageObjectResult>;
  getObjectStream(key: string): Promise<StorageObjectStreamResult>;
  deleteObject(key: string): Promise<void>;
  deleteByPrefix(prefix: string): Promise<{ deletedCount: number }>;
}

/**
 * Returns a short, deterministic version token derived from an immutable storage key.
 * Safe to use in `?v=` query strings for immutable cache busting.
 */
export function extractStorageKeyVersion(key?: string | null): string | null {
  if (!key) return null;
  return createHash("sha256").update(key).digest("hex").slice(0, 12);
}

/**
 * Reads S3-compatible env variables (SeaweedFS / MinIO / AWS S3 / R2).
 * Defaults `forcePathStyle` to true so SeaweedFS path-style URLs work out of the box.
 * Returns null if any required variable is missing.
 */
export function getStorageConfig(): StorageConfig | null {
  const endpoint = process.env.S3_ENDPOINT || process.env.R2_ENDPOINT || "";
  const region = process.env.S3_REGION || process.env.R2_REGION || "us-east-1";
  const accessKeyId =
    process.env.S3_ACCESS_KEY_ID || process.env.R2_ACCESS_KEY_ID || "";
  const secretAccessKey =
    process.env.S3_SECRET_ACCESS_KEY || process.env.R2_SECRET_ACCESS_KEY || "";
  const bucketName =
    process.env.S3_BUCKET_NAME || process.env.R2_BUCKET_NAME || "";
  const forcePathStyleEnv = (process.env.S3_FORCE_PATH_STYLE || "true")
    .trim()
    .toLowerCase();
  const forcePathStyle = forcePathStyleEnv !== "false";

  if (!endpoint || !accessKeyId || !secretAccessKey || !bucketName) {
    return null;
  }

  return {
    endpoint,
    region,
    accessKeyId,
    secretAccessKey,
    bucketName,
    forcePathStyle,
  };
}

export function isStorageConfigured(): boolean {
  return getStorageConfig() !== null;
}

export function createStorageNotConfiguredError(): AppError {
  return new AppError(
    ERROR_CODES.STORAGE_NOT_CONFIGURED,
    "Penyimpanan file (Object Storage S3/R2) belum dikonfigurasi pada server.",
    { status: 503 }
  );
}

export function sanitizeFilename(originalName: string): string {
  const trimmed = originalName.trim().replace(/^.*[\\/]/, "");
  const cleaned = trimmed
    .toLowerCase()
    .replace(/[^a-z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return cleaned || "file";
}

export function validateUploadFile(
  file: { name: string; type: string; size: number },
  kind: UploadValidationKind
): { safeName: string; mimeType: string; sizeBytes: number } {
  if (!file || typeof file.size !== "number" || file.size <= 0) {
    throw new AppError(ERROR_CODES.VALIDATION_ERROR, "File tidak boleh kosong.");
  }

  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      "Ukuran file melebihi batas maksimal 5 MB."
    );
  }

  const normalizedMime = (file.type || "").trim().toLowerCase();
  const allowed = kind === "RECEIPT" ? RECEIPT_MIME_TYPES : IMAGE_MIME_TYPES;

  if (!allowed.has(normalizedMime)) {
    const allowedText =
      kind === "RECEIPT"
        ? "JPEG, PNG, WebP, atau PDF"
        : "JPEG, PNG, atau WebP";
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      `Format file tidak didukung. Gunakan: ${allowedText}.`
    );
  }

  return {
    safeName: sanitizeFilename(file.name),
    mimeType: normalizedMime,
    sizeBytes: file.size,
  };
}

export function buildOrgStorageKey(
  organizationId: string,
  folder: "branding" | "receipts" | "items",
  originalName: string
): string {
  const safeName = sanitizeFilename(originalName);
  return `org/${organizationId}/${folder}/${randomUUID()}-${safeName}`;
}

export function buildUserAvatarStorageKey(userId: string, originalName: string): string {
  const safeName = sanitizeFilename(originalName);
  return `users/${userId}/avatar/${randomUUID()}-${safeName}`;
}

/**
 * Unconfigured adapter used while the S3-compatible provider is pending setup.
 * Zero new npm packages required. Replace implementation inside getStorageAdapter()
 * once S3/R2 provider is finalized (e.g., via @aws-sdk/client-s3).
 */
const unconfiguredAdapter: ObjectStorageAdapter = {
  isConfigured: false,
  async putObject() {
    throw createStorageNotConfiguredError();
  },
  async getObject() {
    throw createStorageNotConfiguredError();
  },
  async getObjectStream() {
    throw createStorageNotConfiguredError();
  },
  async deleteObject() {
    throw createStorageNotConfiguredError();
  },
  async deleteByPrefix() {
    // Safe no-op during org reset when storage is not yet configured
    return { deletedCount: 0 };
  },
};

let cachedClientKey: string | null = null;
let cachedClient: S3Client | null = null;

function getOrCreateS3Client(config: StorageConfig): S3Client {
  const cacheKey = `${config.endpoint}|${config.region}|${config.accessKeyId}|${config.forcePathStyle}`;
  if (cachedClient && cachedClientKey === cacheKey) {
    return cachedClient;
  }

  cachedClient = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    forcePathStyle: config.forcePathStyle,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
  });
  cachedClientKey = cacheKey;
  return cachedClient;
}

export function getStorageAdapter(): ObjectStorageAdapter {
  const config = getStorageConfig();
  if (!config) {
    return unconfiguredAdapter;
  }

  const client = getOrCreateS3Client(config);
  const bucket = config.bucketName;

  return {
    isConfigured: true,

    async putObject({ key, body, contentType, cacheControl }) {
      await client.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: body,
          ContentType: contentType,
          ...(cacheControl ? { CacheControl: cacheControl } : {}),
        })
      );
      return { key };
    },

    async getObject(key) {
      try {
        const res = await client.send(
          new GetObjectCommand({
            Bucket: bucket,
            Key: key,
          })
        );
        if (!res.Body) {
          throw new AppError(
            ERROR_CODES.RESOURCE_NOT_FOUND,
            "File tidak ditemukan di storage."
          );
        }
        const bytes = await res.Body.transformToByteArray();
        return {
          body: bytes,
          contentType: res.ContentType || "application/octet-stream",
          contentLength: res.ContentLength ?? bytes.byteLength,
          etag: res.ETag,
        };
      } catch (err) {
        if (err instanceof AppError) throw err;
        const name = (err as { name?: string })?.name;
        if (name === "NoSuchKey" || name === "NotFound") {
          throw new AppError(
            ERROR_CODES.RESOURCE_NOT_FOUND,
            "File tidak ditemukan di storage."
          );
        }
        throw err;
      }
    },

    async getObjectStream(key) {
      try {
        const res = await client.send(
          new GetObjectCommand({
            Bucket: bucket,
            Key: key,
          })
        );
        if (!res.Body) {
          throw new AppError(
            ERROR_CODES.RESOURCE_NOT_FOUND,
            "File tidak ditemukan di storage."
          );
        }
        const stream = res.Body.transformToWebStream() as ReadableStream<Uint8Array>;
        return {
          stream,
          contentType: res.ContentType || "application/octet-stream",
          contentLength: res.ContentLength,
          etag: res.ETag,
        };
      } catch (err) {
        if (err instanceof AppError) throw err;
        const name = (err as { name?: string })?.name;
        if (name === "NoSuchKey" || name === "NotFound") {
          throw new AppError(
            ERROR_CODES.RESOURCE_NOT_FOUND,
            "File tidak ditemukan di storage."
          );
        }
        throw err;
      }
    },

    async deleteObject(key) {
      await client.send(
        new DeleteObjectCommand({
          Bucket: bucket,
          Key: key,
        })
      );
    },

    async deleteByPrefix(prefix) {
      let deletedCount = 0;
      let continuationToken: string | undefined;

      do {
        const listRes = await client.send(
          new ListObjectsV2Command({
            Bucket: bucket,
            Prefix: prefix,
            ContinuationToken: continuationToken,
          })
        );

        const keys = (listRes.Contents ?? [])
          .map((item) => item.Key)
          .filter((k): k is string => Boolean(k));

        if (keys.length > 0) {
          await client.send(
            new DeleteObjectsCommand({
              Bucket: bucket,
              Delete: {
                Objects: keys.map((Key) => ({ Key })),
                Quiet: true,
              },
            })
          );
          deletedCount += keys.length;
        }

        continuationToken = listRes.IsTruncated
          ? listRes.NextContinuationToken
          : undefined;
      } while (continuationToken);

      return { deletedCount };
    },
  };
}
