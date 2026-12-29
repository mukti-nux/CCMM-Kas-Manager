import sharp from "sharp";

export const TARGET_IMAGE_MAX_BYTES = 500 * 1024; // 500 KB

export interface CompressedUploadResult {
  bytes: Uint8Array;
  mimeType: string;
  sizeBytes: number;
  filename: string;
  compressed: boolean;
}

function replaceExtensionToWebp(filename: string): string {
  const withoutExt = filename.replace(/\.[^.]+$/, "");
  return `${withoutExt || "image"}.webp`;
}

/**
 * Server-side image compression using sharp.
 * - PDFs pass through unchanged.
 * - Images (JPEG/PNG/WebP) are auto-rotated, resized, and compressed to WebP
 *   so the stored object is <= 500 KB whenever feasible (faster on slow networks).
 */
export async function compressImageUploadIfNeeded(params: {
  bytes: Uint8Array;
  mimeType: string;
  filename: string;
  maxBytes?: number;
  maxWidth?: number;
  minWidth?: number;
}): Promise<CompressedUploadResult> {
  const normalizedMime = params.mimeType.trim().toLowerCase();
  const maxBytes = params.maxBytes ?? TARGET_IMAGE_MAX_BYTES;
  const maxWidth = params.maxWidth ?? 1600;
  const minWidth =
    params.minWidth ?? Math.min(maxWidth, Math.max(64, Math.round(maxWidth * 0.5)));

  // PDFs and non-image uploads are kept untouched
  if (!normalizedMime.startsWith("image/")) {
    return {
      bytes: params.bytes,
      mimeType: normalizedMime,
      sizeBytes: params.bytes.byteLength,
      filename: params.filename,
      compressed: false,
    };
  }

  // Already compact WebP within size and dimension bounds? Skip re-encoding.
  if (params.bytes.byteLength <= maxBytes && normalizedMime === "image/webp") {
    if (params.maxWidth === undefined) {
      return {
        bytes: params.bytes,
        mimeType: normalizedMime,
        sizeBytes: params.bytes.byteLength,
        filename: params.filename,
        compressed: false,
      };
    }
    const meta = await sharp(params.bytes).metadata();
    const w = meta.width ?? 0;
    const h = meta.height ?? 0;
    if (w > 0 && h > 0 && w <= maxWidth && h <= maxWidth) {
      return {
        bytes: params.bytes,
        mimeType: normalizedMime,
        sizeBytes: params.bytes.byteLength,
        filename: params.filename,
        compressed: false,
      };
    }
  }

  const midWidth = Math.max(minWidth, Math.round((maxWidth + minWidth) / 2));
  const attempts: Array<{ width: number; quality: number }> = [
    { width: maxWidth, quality: 80 },
    { width: maxWidth, quality: 62 },
    { width: midWidth, quality: 55 },
    { width: minWidth, quality: 42 },
  ];

  let bestBuffer: Buffer | null = null;

  for (const attempt of attempts) {
    const candidate = await sharp(params.bytes)
      .rotate()
      .resize({
        width: attempt.width,
        height: attempt.width,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: attempt.quality, effort: 2 })
      .toBuffer();

    if (!bestBuffer || candidate.byteLength < bestBuffer.byteLength) {
      bestBuffer = candidate;
    }

    if (candidate.byteLength <= maxBytes) {
      return {
        bytes: new Uint8Array(candidate),
        mimeType: "image/webp",
        sizeBytes: candidate.byteLength,
        filename: replaceExtensionToWebp(params.filename),
        compressed: true,
      };
    }
  }

  const fallbackBytes = bestBuffer ? new Uint8Array(bestBuffer) : params.bytes;
  return {
    bytes: fallbackBytes,
    mimeType: bestBuffer ? "image/webp" : normalizedMime,
    sizeBytes: fallbackBytes.byteLength,
    filename: bestBuffer ? replaceExtensionToWebp(params.filename) : params.filename,
    compressed: Boolean(bestBuffer),
  };
}
