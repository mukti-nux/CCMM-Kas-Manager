import { createHash } from "crypto";
import { NextResponse } from "next/server";

export type BinaryAssetResult =
  | {
      notModified: true;
      etag: string;
    }
  | {
      notModified: false;
      stream: ReadableStream<Uint8Array>;
      contentType: string;
      contentLength?: number;
      etag: string;
      filename?: string;
    };

/**
 * Generates a deterministic strong ETag from an immutable storage key.
 * Because every upload uses a fresh UUID in the key, matching keys guarantee identical bytes.
 */
export function buildStorageKeyEtag(storageKey: string): string {
  const digest = createHash("sha256")
    .update(storageKey)
    .digest("base64url")
    .slice(0, 27);
  return `"${digest}"`;
}

function normalizeEtagForWeakCompare(value: string): string {
  const trimmed = value.trim();
  return trimmed.startsWith("W/") ? trimmed.slice(2).trim() : trimmed;
}

/**
 * RFC 7232 weak comparison for `If-None-Match`.
 */
export function matchesIfNoneMatch(
  ifNoneMatch: string | null | undefined,
  etag: string
): boolean {
  if (!ifNoneMatch) return false;
  const target = normalizeEtagForWeakCompare(etag);
  for (const part of ifNoneMatch.split(",")) {
    const token = part.trim();
    if (!token) continue;
    if (token === "*" || normalizeEtagForWeakCompare(token) === target) {
      return true;
    }
  }
  return false;
}

export function createBinaryStreamResponse(
  asset: BinaryAssetResult,
  options: {
    cacheControl: string;
    contentDisposition?: string;
  }
): NextResponse {
  if (asset.notModified) {
    return new NextResponse(null, {
      status: 304,
      headers: {
        ETag: asset.etag,
        "Cache-Control": options.cacheControl,
      },
    });
  }

  const headers: Record<string, string> = {
    "Content-Type": asset.contentType,
    "Cache-Control": options.cacheControl,
    ETag: asset.etag,
  };

  if (typeof asset.contentLength === "number" && Number.isFinite(asset.contentLength)) {
    headers["Content-Length"] = String(asset.contentLength);
  }

  if (options.contentDisposition) {
    headers["Content-Disposition"] = options.contentDisposition;
  } else if (asset.filename) {
    headers["Content-Disposition"] = `inline; filename="${asset.filename}"`;
  }

  return new NextResponse(asset.stream, {
    status: 200,
    headers,
  });
}
