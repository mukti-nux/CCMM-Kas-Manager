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
}): Promise<CompressedUploadResult> {
  const normalizedMime = params.mimeType.trim().toLowerCase();
  const maxBytes = params.maxBytes ?? TARGET_IMAGE_MAX_BYTES;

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

  // Already compact and under target size? Keep original bytes or gently optimize
  if (params.bytes.byteLength <= maxBytes && normalizedMime === "image/webp") {
    return {
      bytes: params.bytes,
      mimeType: normalizedMime,
      sizeBytes: params.bytes.byteLength,
      filename: params.filename,
      compressed: false,
    };
  }

  const widthSteps = [1600, 1280, 1024, 800];
  const qualitySteps = [82, 72, 62, 52, 42];
  let bestBuffer: Buffer | null = null;

  for (const width of widthSteps) {
    for (const quality of qualitySteps) {
      const candidate = await sharp(params.bytes)
        .rotate()
        .resize({ width, height: width, fit: "inside", withoutEnlargement: true })
        .webp({ quality, effort: 4 })
        .toBuffer();

      bestBuffer = candidate;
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
