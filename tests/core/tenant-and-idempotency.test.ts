import { describe, expect, it } from "vitest";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { redactAuditMetadata } from "@/modules/audit/audit-service";
import { PERMISSIONS } from "@/modules/auth/permissions";
import { assertValidUuid, checkMembershipAccess } from "@/modules/auth/tenant-guard";
import {
  evaluateIdempotencyEntry,
  hashTransactionRequestPayload,
} from "@/modules/transactions/transaction-service";

describe("tenant isolation guard", () => {
  it("rejects users without membership using ORGANIZATION_NOT_FOUND (no tenant leak)", () => {
    try {
      checkMembershipAccess(null, PERMISSIONS.DASHBOARD_READ);
      expect.unreachable("Should have thrown");
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe(ERROR_CODES.ORGANIZATION_NOT_FOUND);
      expect((err as AppError).status).toBe(404);
    }
  });

  it("rejects INACTIVE memberships", () => {
    expect(() =>
      checkMembershipAccess(
        {
          id: "m-1",
          organizationId: "11111111-1111-1111-1111-111111111111",
          role: "OWNER",
          status: "INACTIVE",
        },
        PERMISSIONS.DASHBOARD_READ
      )
    ).toThrow(AppError);
  });

  it("allows ACTIVE membership with required permission", () => {
    const member = checkMembershipAccess(
      {
        id: "m-2",
        organizationId: "11111111-1111-1111-1111-111111111111",
        role: "TREASURER",
        status: "ACTIVE",
      },
      PERMISSIONS.ACCOUNTS_MANAGE
    );
    expect(member.role).toBe("TREASURER");
  });

  it("rejects malformed UUIDs", () => {
    expect(() => assertValidUuid("not-a-uuid", "organizationId")).toThrow(AppError);
    let threw = false;
    try {
      assertValidUuid("11111111-1111-4111-8111-111111111111", "organizationId");
    } catch {
      threw = true;
    }
    expect(threw).toBe(false);
  });
});

describe("idempotency replay and conflict behavior", () => {
  const basePayload = {
    accountId: "11111111-1111-4111-8111-111111111111",
    categoryId: "22222222-2222-4222-8222-222222222222",
    type: "INCOME" as const,
    amount: "150000.00",
    description: "Iuran anggota",
    occurredAt: "2026-11-06T08:30:00.000Z",
  };

  it("proceeds when no idempotency record exists", () => {
    const hash = hashTransactionRequestPayload(basePayload);
    const decision = evaluateIdempotencyEntry(null, hash);
    expect(decision).toEqual({ action: "proceed" });
  });

  it("replays stored response when payload hash matches", () => {
    const hash = hashTransactionRequestPayload(basePayload);
    const storedBody = { transaction: { id: "tx-1", amount: "150000.00" } };
    const decision = evaluateIdempotencyEntry(
      {
        requestHash: hash,
        responseStatus: 201,
        responseBody: storedBody,
      },
      hash
    );
    expect(decision).toEqual({
      action: "replay",
      status: 201,
      body: storedBody,
    });
  });

  it("throws IDEMPOTENCY_CONFLICT when same key is reused with different payload", () => {
    const firstHash = hashTransactionRequestPayload(basePayload);
    const modifiedHash = hashTransactionRequestPayload({
      ...basePayload,
      amount: "250000.00",
    });

    try {
      evaluateIdempotencyEntry(
        {
          requestHash: firstHash,
          responseStatus: 201,
          responseBody: { ok: true },
        },
        modifiedHash
      );
      expect.unreachable("Should have thrown IDEMPOTENCY_CONFLICT");
    } catch (err) {
      expect(err).toBeInstanceOf(AppError);
      expect((err as AppError).code).toBe(ERROR_CODES.IDEMPOTENCY_CONFLICT);
      expect((err as AppError).status).toBe(409);
    }
  });
});

describe("audit metadata redaction", () => {
  it("redacts sensitive keys recursively", () => {
    const sanitized = redactAuditMetadata({
      action: "LOGIN",
      password: "secret-password",
      nested: {
        apiKey: "evo-key-123",
        tokenHash: "abc",
        safeField: "ok",
      },
    });

    expect(sanitized).toEqual({
      action: "LOGIN",
      password: "[REDACTED]",
      nested: {
        apiKey: "[REDACTED]",
        tokenHash: "[REDACTED]",
        safeField: "ok",
      },
    });
  });
});
