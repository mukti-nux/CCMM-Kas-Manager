import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppError, ERROR_CODES } from "@/lib/errors";
import type { TenantContext } from "@/modules/auth/tenant-guard";

const ORG_ID = "11111111-1111-4111-8111-111111111111";
const USER_ID = "22222222-2222-4222-8222-222222222222";
const ACC_1_ID = "33333333-3333-4333-8333-333333333331";
const ACC_2_ID = "33333333-3333-4333-8333-333333333332";
const TX_1_ID = "44444444-4444-4444-8444-444444444441";
const TX_2_ID = "44444444-4444-4444-8444-444444444442";
const EVENT_ID = "55555555-5555-4555-8555-555555555555";

const mockTx = {
  cashTransaction: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
    updateMany: vi.fn(),
    delete: vi.fn(),
    deleteMany: vi.fn(),
    groupBy: vi.fn(),
  },
  cashAccount: {
    findFirst: vi.fn(),
    findMany: vi.fn(),
  },
  transactionDraft: {
    updateMany: vi.fn(),
  },
  transactionAttachment: {
    findMany: vi.fn(),
    deleteMany: vi.fn(),
  },
  transactionRevision: {
    deleteMany: vi.fn(),
  },
  publicReportLink: {
    deleteMany: vi.fn(),
  },
  event: {
    findFirst: vi.fn(),
    delete: vi.fn(),
  },
  auditLog: {
    create: vi.fn(),
  },
};

const mockPrisma = {
  $transaction: vi.fn(async (cb: (tx: typeof mockTx) => Promise<unknown>) => cb(mockTx)),
  $queryRaw: vi.fn(),
  cashAccount: {
    findMany: vi.fn(),
    findFirst: vi.fn(),
  },
  cashTransaction: {
    findMany: vi.fn(),
    groupBy: vi.fn(),
  },
  category: {
    findMany: vi.fn(),
  },
};

const mockDeleteObject = vi.fn();

vi.mock("@/lib/db", () => ({
  prisma: mockPrisma,
}));

vi.mock("@/lib/storage", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/storage")>();
  return {
    ...actual,
    getStorageAdapter: () => ({
      isConfigured: true,
      deleteObject: mockDeleteObject,
    }),
  };
});

const ctx: TenantContext = {
  organizationId: ORG_ID,
  membershipId: "66666666-6666-4666-8666-666666666666",
  role: "OWNER",
  user: {
    id: USER_ID,
    email: "owner@example.com",
    name: "Owner Test",
    clerkUserId: null,
  },
  organization: {
    id: ORG_ID,
    name: "CCMM Test",
    slug: "ccmm-test",
    currency: "IDR",
    timezone: "Asia/Jakarta",
  },
};

describe("Feature 3: deleteTransaction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("deletes attachments, revisions, unlinks drafts, deletes transaction, writes audit log, and reverts balance", async () => {
    const { deleteTransaction } = await import("@/modules/transactions/transaction-service");

    mockTx.cashTransaction.findFirst.mockResolvedValueOnce({
      id: TX_1_ID,
      organizationId: ORG_ID,
      accountId: ACC_1_ID,
      type: "EXPENSE",
      amount: "150000.00",
      description: "Beli kertas A4",
      status: "POSTED",
      eventId: null,
      occurredAt: new Date("2026-04-01T10:00:00.000Z"),
      attachments: [{ id: "att-1", storageKey: "org/x/receipts/nota.webp" }],
      reversedBy: null,
    });
    mockTx.cashAccount.findFirst.mockResolvedValueOnce({
      id: ACC_1_ID,
      openingBalance: "1000000.00",
      organization: { currency: "IDR" },
    });
    mockTx.cashTransaction.groupBy.mockResolvedValueOnce([]);
    mockDeleteObject.mockResolvedValueOnce(undefined);

    const res = await deleteTransaction(ctx, TX_1_ID, "req-1");

    expect(mockTx.transactionDraft.updateMany).toHaveBeenCalledWith({
      where: { organizationId: ORG_ID, postedTransactionId: TX_1_ID },
      data: { postedTransactionId: null },
    });
    expect(mockTx.transactionAttachment.deleteMany).toHaveBeenCalledWith({
      where: { organizationId: ORG_ID, transactionId: TX_1_ID },
    });
    expect(mockTx.transactionRevision.deleteMany).toHaveBeenCalledWith({
      where: { organizationId: ORG_ID, transactionId: TX_1_ID },
    });
    expect(mockTx.cashTransaction.delete).toHaveBeenCalledWith({
      where: { id: TX_1_ID },
    });
    expect(mockTx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "TRANSACTION_DELETED",
          entityType: "CashTransaction",
          entityId: TX_1_ID,
        }),
      })
    );
    expect(mockDeleteObject).toHaveBeenCalledWith("org/x/receipts/nota.webp");
    expect(res).toEqual({
      deletedId: TX_1_ID,
      accountId: ACC_1_ID,
      balance: {
        accountId: ACC_1_ID,
        amount: "1000000.00",
        currency: "IDR",
      },
    });
  });

  it("blocks deletion when transaction has a linked reversal (reversedBy)", async () => {
    const { deleteTransaction } = await import("@/modules/transactions/transaction-service");

    mockTx.cashTransaction.findFirst.mockResolvedValueOnce({
      id: TX_1_ID,
      organizationId: ORG_ID,
      accountId: ACC_1_ID,
      type: "EXPENSE",
      amount: "150000.00",
      description: "Sudah di-reverse",
      status: "POSTED",
      eventId: null,
      occurredAt: new Date("2026-04-01T10:00:00.000Z"),
      attachments: [],
      reversedBy: { id: TX_2_ID },
    });

    await expect(deleteTransaction(ctx, TX_1_ID)).rejects.toMatchObject({
      code: ERROR_CODES.VALIDATION_ERROR,
    });
    expect(mockTx.cashTransaction.delete).not.toHaveBeenCalled();
  });
});

describe("Feature 3: deleteEvent", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("deletes share links, attachments, revisions, all event transactions, and the event itself", async () => {
    const { deleteEvent } = await import("@/modules/events/event-service");

    mockTx.event.findFirst.mockResolvedValueOnce({
      id: EVENT_ID,
      name: "Baksos Ramadhan",
      status: "ACTIVE",
    });
    mockTx.cashTransaction.findMany.mockResolvedValueOnce([
      { id: TX_1_ID, amount: "200000.00", type: "EXPENSE", status: "POSTED" },
      { id: TX_2_ID, amount: "50000.00", type: "EXPENSE", status: "POSTED" },
    ]);
    mockTx.transactionAttachment.findMany.mockResolvedValueOnce([
      { storageKey: "org/x/receipts/a.webp" },
    ]);
    mockDeleteObject.mockResolvedValueOnce(undefined);

    const res = await deleteEvent(ctx, EVENT_ID, "req-2");

    expect(mockTx.cashTransaction.updateMany).toHaveBeenCalledWith({
      where: {
        organizationId: ORG_ID,
        reversalOfTransactionId: { in: [TX_1_ID, TX_2_ID] },
      },
      data: { reversalOfTransactionId: null },
    });
    expect(mockTx.transactionDraft.updateMany).toHaveBeenCalledWith({
      where: {
        organizationId: ORG_ID,
        postedTransactionId: { in: [TX_1_ID, TX_2_ID] },
      },
      data: { postedTransactionId: null },
    });
    expect(mockTx.transactionAttachment.deleteMany).toHaveBeenCalledWith({
      where: {
        organizationId: ORG_ID,
        transactionId: { in: [TX_1_ID, TX_2_ID] },
      },
    });
    expect(mockTx.transactionRevision.deleteMany).toHaveBeenCalledWith({
      where: {
        organizationId: ORG_ID,
        transactionId: { in: [TX_1_ID, TX_2_ID] },
      },
    });
    expect(mockTx.cashTransaction.deleteMany).toHaveBeenCalledWith({
      where: {
        organizationId: ORG_ID,
        id: { in: [TX_1_ID, TX_2_ID] },
      },
    });
    expect(mockTx.publicReportLink.deleteMany).toHaveBeenCalledWith({
      where: { organizationId: ORG_ID, eventId: EVENT_ID },
    });
    expect(mockTx.event.delete).toHaveBeenCalledWith({
      where: { id: EVENT_ID },
    });
    expect(mockTx.auditLog.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          action: "EVENT_DELETED",
          entityType: "Event",
          entityId: EVENT_ID,
        }),
      })
    );
    expect(mockDeleteObject).toHaveBeenCalledWith("org/x/receipts/a.webp");
    expect(res).toEqual({
      deletedId: EVENT_ID,
      deletedTransactionCount: 2,
    });
  });
});

describe("Feature 2: getDashboardSummary accountId filter", () => {
  const accountsFixture = [
    {
      id: ACC_1_ID,
      name: "Kas Tunai",
      type: "CASH" as const,
      openingBalance: "1000000.00",
      openingDate: new Date("2026-01-01T00:00:00.000Z"),
      isActive: true,
    },
    {
      id: ACC_2_ID,
      name: "Bank BCA",
      type: "BANK" as const,
      openingBalance: "500000.00",
      openingDate: new Date("2026-01-01T00:00:00.000Z"),
      isActive: true,
    },
  ];

  beforeEach(() => {
    vi.clearAllMocks();
    mockPrisma.cashAccount.findMany.mockResolvedValue(accountsFixture);
    mockPrisma.$queryRaw.mockResolvedValue([]);
    mockPrisma.category.findMany.mockResolvedValue([]);
    mockPrisma.cashTransaction.findMany.mockResolvedValue([]);
  });

  it("returns combined totalBalance across all accounts when accountId is omitted", async () => {
    const { getDashboardSummary } = await import("@/modules/reports/report-service");

    // 1st groupBy: getCategoryBreakdown, 2nd: getOrganizationBalances (current),
    // 3rd: getOrganizationBalances (before period), 4th: getPeriodSummary period totals
    mockPrisma.cashTransaction.groupBy
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { accountId: ACC_1_ID, type: "INCOME", _sum: { amount: "200000.00" } },
        { accountId: ACC_2_ID, type: "EXPENSE", _sum: { amount: "100000.00" } },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { type: "INCOME", _sum: { amount: "200000.00" } },
        { type: "EXPENSE", _sum: { amount: "100000.00" } },
      ]);

    const res = await getDashboardSummary(ctx, {});

    expect(res.selectedAccountId).toBeNull();
    // ACC_1 = 1,200,000 + ACC_2 = 400,000 => 1,600,000.00
    expect(res.totalBalance).toBe("1600000.00");
    expect(res.accounts).toHaveLength(2);
    expect(res.periodSummary.totalIncome).toBe("200000.00");
    expect(res.periodSummary.totalExpense).toBe("100000.00");
    expect(mockPrisma.cashTransaction.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId: ORG_ID },
      })
    );
  });

  it("filters totalBalance, recentTransactions, and periodSummary to selected accountId while keeping all accounts in dropdown", async () => {
    const { getDashboardSummary } = await import("@/modules/reports/report-service");

    mockPrisma.cashTransaction.groupBy
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { accountId: ACC_1_ID, type: "INCOME", _sum: { amount: "200000.00" } },
        { accountId: ACC_2_ID, type: "EXPENSE", _sum: { amount: "100000.00" } },
      ])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { type: "EXPENSE", _sum: { amount: "100000.00" } },
      ]);

    const res = await getDashboardSummary(ctx, { accountId: ACC_2_ID });

    expect(res.selectedAccountId).toBe(ACC_2_ID);
    // Only ACC_2 balance: 500,000 - 100,000 = 400,000.00
    expect(res.totalBalance).toBe("400000.00");
    // Full accounts list still returned for dropdown
    expect(res.accounts).toHaveLength(2);
    expect(res.periodSummary.totalExpense).toBe("100000.00");
    expect(res.periodSummary.totalIncome).toBe("0.00");
    expect(mockPrisma.cashTransaction.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { organizationId: ORG_ID, accountId: ACC_2_ID },
      })
    );
  });

  it("throws RESOURCE_NOT_FOUND when accountId does not belong to organization", async () => {
    const { getDashboardSummary } = await import("@/modules/reports/report-service");
    mockPrisma.cashTransaction.groupBy.mockResolvedValue([]);

    await expect(
      getDashboardSummary(ctx, {
        accountId: "99999999-9999-4999-8999-999999999999",
      })
    ).rejects.toBeInstanceOf(AppError);
  });
});
