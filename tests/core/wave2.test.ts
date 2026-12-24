import { beforeEach, describe, expect, it } from "vitest";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { checkRateLimit, resetRateLimiterForTests } from "@/lib/rate-limit";
import {
  MAX_UPLOAD_SIZE_BYTES,
  sanitizeFilename,
  validateUploadFile,
} from "@/lib/storage";
import { calculateEventTotals } from "@/modules/events/event-service";
import { validateResetGuards } from "@/modules/reset/reset-service";
import { hashShareCode, shareCodeSchema } from "@/modules/share/share-service";

describe("Event dynamic totals (decimal.js)", () => {
  it("counts only POSTED transactions and computes remaining budget accurately", () => {
    const totals = calculateEventTotals("5000000.00", [
      { type: "EXPENSE", status: "POSTED", amount: "1250000.25" },
      { type: "EXPENSE", status: "POSTED", amount: "249999.75" },
      { type: "EXPENSE", status: "VOIDED", amount: "999999.00" },
      { type: "INCOME", status: "POSTED", amount: "500000.00" },
    ]);

    expect(totals.totalExpense).toBe("1500000.00");
    expect(totals.totalIncome).toBe("500000.00");
    expect(totals.netExpense).toBe("1000000.00");
    expect(totals.budgetRemaining).toBe("3500000.00");
    expect(totals.postedCount).toBe(3);
  });

  it("handles null budget cleanly", () => {
    const totals = calculateEventTotals(null, [
      { type: "EXPENSE", status: "POSTED", amount: "75000.00" },
    ]);
    expect(totals.budget).toBeNull();
    expect(totals.budgetRemaining).toBeNull();
    expect(totals.totalExpense).toBe("75000.00");
  });
});

describe("Public share code validation & hashing", () => {
  it("accepts valid 4-32 char lowercase/digit/hyphen codes", () => {
    expect(shareCodeSchema.parse("belanja-baksos-2026")).toBe("belanja-baksos-2026");
    expect(shareCodeSchema.parse("Baksos2026")).toBe("baksos2026");
  });

  it("rejects too short, invalid chars, or leading/trailing hyphens", () => {
    expect(shareCodeSchema.safeParse("abc").success).toBe(false);
    expect(shareCodeSchema.safeParse("a".repeat(33)).success).toBe(false);
    expect(shareCodeSchema.safeParse("-leading").success).toBe(false);
    expect(shareCodeSchema.safeParse("trailing-").success).toBe(false);
    expect(shareCodeSchema.safeParse("bad_code!").success).toBe(false);
  });

  it("hashes share codes deterministically and case-insensitively", () => {
    expect(hashShareCode("Baksos-2026")).toBe(hashShareCode("baksos-2026"));
    expect(hashShareCode("baksos-2026") !== hashShareCode("baksos-2027")).toBe(true);
  });
});

describe("Rate limiter (sliding window)", () => {
  beforeEach(() => {
    resetRateLimiterForTests();
  });

  it("allows requests within limit and blocks excess", () => {
    const opts = { maxRequests: 2, windowMs: 60_000 };
    expect(checkRateLimit("share:127.0.0.1", opts).allowed).toBe(true);
    expect(checkRateLimit("share:127.0.0.1", opts).allowed).toBe(true);
    const blocked = checkRateLimit("share:127.0.0.1", opts);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    // Different key is independent
    expect(checkRateLimit("share:10.0.0.2", opts).allowed).toBe(true);
  });
});

describe("Reset DB 3 safety guards", () => {
  it("allows OWNER with matching confirmPhrase and valid password", () => {
    let threw = false;
    try {
      validateResetGuards({
        role: "OWNER",
        orgSlug: "ccmm-pusat",
        confirmPhrase: "RESET ccmm-pusat",
        passwordValid: true,
      });
    } catch {
      threw = true;
    }
    expect(threw).toBe(false);
  });

  it("rejects non-OWNER roles with INSUFFICIENT_PERMISSION", () => {
    try {
      validateResetGuards({
        role: "ADMIN",
        orgSlug: "ccmm-pusat",
        confirmPhrase: "RESET ccmm-pusat",
        passwordValid: true,
      });
      expect.unreachable("Should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe(ERROR_CODES.INSUFFICIENT_PERMISSION);
      expect((err as AppError).status).toBe(403);
    }
  });

  it("rejects mismatched confirmPhrase", () => {
    try {
      validateResetGuards({
        role: "OWNER",
        orgSlug: "ccmm-pusat",
        confirmPhrase: "reset ccmm-pusat",
        passwordValid: true,
      });
      expect.unreachable("Should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe(ERROR_CODES.VALIDATION_ERROR);
    }
  });

  it("rejects invalid password", () => {
    try {
      validateResetGuards({
        role: "OWNER",
        orgSlug: "ccmm-pusat",
        confirmPhrase: "RESET ccmm-pusat",
        passwordValid: false,
      });
      expect.unreachable("Should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe(ERROR_CODES.UNAUTHENTICATED);
    }
  });
});

describe("Storage upload validation (provider-agnostic)", () => {
  it("accepts valid images and PDF receipts up to 5 MB", () => {
    const img = validateUploadFile(
      { name: "Nota Belanja.PNG", type: "image/png", size: 1024 },
      "ITEM"
    );
    expect(img.safeName).toBe("nota-belanja.png");
    expect(img.mimeType).toBe("image/png");

    const pdf = validateUploadFile(
      { name: "invoice.pdf", type: "application/pdf", size: MAX_UPLOAD_SIZE_BYTES },
      "RECEIPT"
    );
    expect(pdf.mimeType).toBe("application/pdf");
  });

  it("rejects PDF for ITEM/IMAGE and rejects files > 5 MB", () => {
    expect(() =>
      validateUploadFile(
        { name: "doc.pdf", type: "application/pdf", size: 1000 },
        "ITEM"
      )
    ).toThrow(AppError);

    expect(() =>
      validateUploadFile(
        { name: "big.png", type: "image/png", size: MAX_UPLOAD_SIZE_BYTES + 1 },
        "RECEIPT"
      )
    ).toThrow(AppError);

    expect(() =>
      validateUploadFile({ name: "empty.png", type: "image/png", size: 0 }, "IMAGE")
    ).toThrow(AppError);
  });

  it("sanitizes path traversal attempts in filenames", () => {
    expect(sanitizeFilename("../../etc/passwd.png")).toBe("passwd.png");
  });
});
