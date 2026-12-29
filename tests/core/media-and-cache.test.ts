import sharp from "sharp";
import { describe, expect, it } from "vitest";
import { ok } from "@/lib/api-response";
import {
  buildStorageKeyEtag,
  createBinaryStreamResponse,
  matchesIfNoneMatch,
} from "@/lib/binary-response";
import { compressImageUploadIfNeeded } from "@/lib/image-compress";
import { extractStorageKeyVersion } from "@/lib/storage";

describe("Binary streaming response & ETag helpers", () => {
  it("builds deterministic strong ETags and matches weak/strong/wildcard If-None-Match", () => {
    const etag = buildStorageKeyEtag("org/123/branding/uuid-logo.webp");
    expect(etag.startsWith('"') && etag.endsWith('"')).toBe(true);
    expect(etag).toBe(buildStorageKeyEtag("org/123/branding/uuid-logo.webp"));
    expect(etag).not.toBe(buildStorageKeyEtag("org/123/branding/uuid-other.webp"));

    expect(matchesIfNoneMatch(etag, etag)).toBe(true);
    expect(matchesIfNoneMatch(`W/${etag}`, etag)).toBe(true);
    expect(matchesIfNoneMatch(`"other", ${etag}`, etag)).toBe(true);
    expect(matchesIfNoneMatch("*", etag)).toBe(true);
    expect(matchesIfNoneMatch('"mismatch"', etag)).toBe(false);
    expect(matchesIfNoneMatch(null, etag)).toBe(false);
  });

  it("returns 304 Not Modified with ETag and Cache-Control when notModified is true", async () => {
    const etag = buildStorageKeyEtag("users/u1/avatar/abc-pic.webp");
    const res = createBinaryStreamResponse(
      { notModified: true, etag },
      { cacheControl: "private, max-age=86400" }
    );

    expect(res.status).toBe(304);
    expect(res.headers.get("etag")).toBe(etag);
    expect(res.headers.get("cache-control")).toBe("private, max-age=86400");
    expect(await res.text()).toBe("");
  });

  it("streams binary body with Content-Type, Content-Length, ETag, and Content-Disposition", async () => {
    const payload = new Uint8Array([1, 2, 3, 4]);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(payload);
        controller.close();
      },
    });
    const etag = buildStorageKeyEtag("org/1/receipts/abc-nota.webp");
    const res = createBinaryStreamResponse(
      {
        notModified: false,
        stream,
        contentType: "image/webp",
        contentLength: payload.byteLength,
        etag,
        filename: "nota.webp",
      },
      { cacheControl: "public, max-age=86400, immutable" }
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("image/webp");
    expect(res.headers.get("content-length")).toBe("4");
    expect(res.headers.get("etag")).toBe(etag);
    expect(res.headers.get("cache-control")).toBe("public, max-age=86400, immutable");
    expect(res.headers.get("content-disposition")).toBe('inline; filename="nota.webp"');
    const out = new Uint8Array(await res.arrayBuffer());
    expect(Array.from(out)).toEqual([1, 2, 3, 4]);
  });

  it("derives short deterministic version tokens from storage keys", () => {
    expect(extractStorageKeyVersion(null)).toBeNull();
    expect(extractStorageKeyVersion("")).toBeNull();
    const v1 = extractStorageKeyVersion("org/1/branding/uuid-logo.webp");
    const v2 = extractStorageKeyVersion("org/1/branding/uuid-logo2.webp");
    expect(v1).toMatch(/^[a-f0-9]{12}$/);
    expect(v1).not.toBe(v2);
  });
});

describe("ok() response helper backwards compatibility & custom headers", () => {
  it("preserves numeric status overload and supports headers init", async () => {
    const created = ok({ id: "1" }, 201);
    expect(created.status).toBe(201);
    expect(await created.json()).toEqual({ success: true, data: { id: "1" } });

    const cached = ok(
      { items: [] },
      { headers: { "Cache-Control": "private, max-age=30, stale-while-revalidate=120" } }
    );
    expect(cached.status).toBe(200);
    expect(cached.headers.get("cache-control")).toBe(
      "private, max-age=30, stale-while-revalidate=120"
    );
  });
});

describe("compressImageUploadIfNeeded custom asset bounds", () => {
  it("resizes and compresses images to WebP within asset-specific maxWidth and maxBytes", async () => {
    const png = await sharp({
      create: {
        width: 800,
        height: 800,
        channels: 4,
        background: { r: 250, g: 204, b: 21, alpha: 1 },
      },
    })
      .png()
      .toBuffer();

    const result = await compressImageUploadIfNeeded({
      bytes: new Uint8Array(png),
      mimeType: "image/png",
      filename: "favicon.png",
      maxBytes: 20 * 1024,
      maxWidth: 128,
    });

    expect(result.compressed).toBe(true);
    expect(result.mimeType).toBe("image/webp");
    expect(result.filename).toBe("favicon.webp");
    expect(result.sizeBytes).toBeLessThanOrEqual(20 * 1024);

    const meta = await sharp(result.bytes).metadata();
    expect(meta.width).toBeLessThanOrEqual(128);
    expect(meta.height).toBeLessThanOrEqual(128);
  });

  it("passes PDFs through untouched", async () => {
    const pdfBytes = new Uint8Array([0x25, 0x50, 0x44, 0x46]);
    const result = await compressImageUploadIfNeeded({
      bytes: pdfBytes,
      mimeType: "application/pdf",
      filename: "receipt.pdf",
    });
    expect(result.compressed).toBe(false);
    expect(result.mimeType).toBe("application/pdf");
    expect(result.sizeBytes).toBe(4);
  });
});
