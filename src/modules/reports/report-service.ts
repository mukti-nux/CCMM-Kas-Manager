import { Prisma, type TransactionStatus, type TransactionType } from "@prisma/client";
import { prisma } from "@/lib/db";
import { AppError, ERROR_CODES } from "@/lib/errors";
import { addMoney, formatMoneyString, subMoney, toDecimal } from "@/lib/money";
import { assertValidUuid, type TenantContext } from "@/modules/auth/tenant-guard";
import {
  calculateBalanceFromTotals,
  type CashAccountBalanceInput,
  getOrganizationBalances,
} from "@/modules/balance/balance-service";
import { serializeTransaction } from "@/modules/transactions/transaction-service";

const TIMEZONE_OFFSET_MAP: Record<string, string> = {
  "Asia/Jakarta": "+07:00",
  "Asia/Makassar": "+08:00",
  "Asia/Jayapura": "+09:00",
  UTC: "+00:00",
};

const dateFormatterCache = new Map<string, Intl.DateTimeFormat>();

function getDateFormatter(timezone: string): Intl.DateTimeFormat {
  let formatter = dateFormatterCache.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    });
    dateFormatterCache.set(timezone, formatter);
  }
  return formatter;
}

function getTimezoneOffset(timezone: string): string {
  return TIMEZONE_OFFSET_MAP[timezone] ?? "+07:00";
}

function getLocalDateParts(date: Date, timezone: string) {
  const formatter = getDateFormatter(timezone);
  const parts = formatter.formatToParts(date);
  const year = parts.find((p) => p.type === "year")?.value ?? "2026";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return { year, month, day, dateStr: `${year}-${month}-${day}` };
}

function parsePeriodBounds(
  fromStr: string | null | undefined,
  toStr: string | null | undefined,
  timezone: string
): {
  fromDate: string;
  toDate: string;
  startUtc: Date;
  endUtc: Date;
} {
  const offset = getTimezoneOffset(timezone);
  const nowParts = getLocalDateParts(new Date(), timezone);
  const defaultFrom = `${nowParts.year}-${nowParts.month}-01`;
  const lastDay = new Date(
    Number(nowParts.year),
    Number(nowParts.month),
    0
  ).getDate();
  const defaultTo = `${nowParts.year}-${nowParts.month}-${String(lastDay).padStart(2, "0")}`;

  const fromDate =
    fromStr && /^\d{4}-\d{2}-\d{2}$/.test(fromStr) ? fromStr : defaultFrom;
  const toDate =
    toStr && /^\d{4}-\d{2}-\d{2}$/.test(toStr) ? toStr : defaultTo;

  const startUtc = new Date(`${fromDate}T00:00:00.000${offset}`);
  const endUtc = new Date(`${toDate}T23:59:59.999${offset}`);

  return { fromDate, toDate, startUtc, endUtc };
}

export interface ReportFilterQuery {
  from?: string | null;
  to?: string | null;
  accountId?: string | null;
  categoryId?: string | null;
  type?: TransactionType | null;
}

export async function getPeriodSummary(
  ctx: TenantContext,
  query: ReportFilterQuery = {},
  options: { accounts?: readonly CashAccountBalanceInput[] } = {}
) {
  const { fromDate, toDate, startUtc, endUtc } = parsePeriodBounds(
    query.from,
    query.to,
    ctx.organization.timezone
  );

  const where: Prisma.CashTransactionWhereInput = {
    organizationId: ctx.organizationId,
    status: "POSTED",
    occurredAt: {
      gte: startUtc,
      lte: endUtc,
    },
    ...(query.accountId ? { accountId: query.accountId } : {}),
    ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    ...(query.type ? { type: query.type } : {}),
  };

  // Run opening balance (as of just before startUtc) and period aggregation in parallel
  const [balancesBefore, grouped] = await Promise.all([
    getOrganizationBalances(ctx.organizationId, {
      before: startUtc,
      includeInactive: true,
      accounts: options.accounts,
    }),
    prisma.cashTransaction.groupBy({
      by: ["type"],
      where,
      _sum: { amount: true },
    }),
  ]);

  const openingBalance = query.accountId
    ? balancesBefore.accounts.find((a) => a.id === query.accountId)?.currentBalance ??
      "0.00"
    : balancesBefore.totalBalance;

  let totalIncome = toDecimal(0);
  let totalExpense = toDecimal(0);

  for (const row of grouped) {
    const val = row._sum.amount ? row._sum.amount.toString() : "0";
    if (row.type === "INCOME") {
      totalIncome = addMoney(totalIncome, val);
    } else if (row.type === "EXPENSE") {
      totalExpense = addMoney(totalExpense, val);
    }
  }

  const netCashflow = subMoney(totalIncome, totalExpense);
  const closingBalance = calculateBalanceFromTotals(
    openingBalance,
    totalIncome,
    totalExpense
  );

  return {
    period: {
      from: fromDate,
      to: toDate,
      timezone: ctx.organization.timezone,
    },
    openingBalance: formatMoneyString(openingBalance),
    totalIncome: formatMoneyString(totalIncome),
    totalExpense: formatMoneyString(totalExpense),
    netCashflow: formatMoneyString(netCashflow),
    closingBalance,
    currency: ctx.organization.currency,
  };
}

export async function getCashflowSeries(
  ctx: TenantContext,
  query: ReportFilterQuery & { granularity?: "day" | "month" } = {}
) {
  const { fromDate, toDate, startUtc, endUtc } = parsePeriodBounds(
    query.from,
    query.to,
    ctx.organization.timezone
  );

  const granularity = query.granularity ?? "day";
  const tz = ctx.organization.timezone || "Asia/Jakarta";
  const truncUnit = granularity === "month" ? "month" : "day";
  const dateFormat = granularity === "month" ? "YYYY-MM" : "YYYY-MM-DD";

  const accountFilter = query.accountId
    ? Prisma.sql`AND "accountId" = ${query.accountId}::uuid`
    : Prisma.empty;
  const categoryFilter = query.categoryId
    ? Prisma.sql`AND "categoryId" = ${query.categoryId}::uuid`
    : Prisma.empty;

  const rows = await prisma.$queryRaw<
    Array<{ bucket: string; type: TransactionType; total: string | null }>
  >(Prisma.sql`
    SELECT
      TO_CHAR(DATE_TRUNC(${truncUnit}, ("occurredAt" AT TIME ZONE 'UTC') AT TIME ZONE ${tz}), ${dateFormat}) AS bucket,
      "type",
      SUM("amount")::text AS total
    FROM "CashTransaction"
    WHERE "organizationId" = ${ctx.organizationId}::uuid
      AND "status" = 'POSTED'::"TransactionStatus"
      AND "occurredAt" >= ${startUtc}
      AND "occurredAt" <= ${endUtc}
      ${accountFilter}
      ${categoryFilter}
    GROUP BY bucket, "type"
    ORDER BY bucket ASC
  `);

  const bucketMap = new Map<
    string,
    { key: string; income: ReturnType<typeof toDecimal>; expense: ReturnType<typeof toDecimal> }
  >();

  for (const row of rows) {
    const key = row.bucket;
    const current = bucketMap.get(key) ?? {
      key,
      income: toDecimal(0),
      expense: toDecimal(0),
    };
    const val = row.total ?? "0";
    if (row.type === "INCOME") {
      current.income = addMoney(current.income, val);
    } else {
      current.expense = addMoney(current.expense, val);
    }
    bucketMap.set(key, current);
  }

  const series = Array.from(bucketMap.values())
    .sort((a, b) => a.key.localeCompare(b.key))
    .map((bucket) => ({
      date: bucket.key,
      label: bucket.key,
      income: formatMoneyString(bucket.income),
      expense: formatMoneyString(bucket.expense),
      net: formatMoneyString(subMoney(bucket.income, bucket.expense)),
    }));

  return {
    period: { from: fromDate, to: toDate, timezone: ctx.organization.timezone },
    granularity,
    currency: ctx.organization.currency,
    series,
  };
}

export async function getCategoryBreakdown(
  ctx: TenantContext,
  query: ReportFilterQuery = {}
) {
  const { fromDate, toDate, startUtc, endUtc } = parsePeriodBounds(
    query.from,
    query.to,
    ctx.organization.timezone
  );

  const filterType: TransactionType = query.type ?? "EXPENSE";

  const grouped = await prisma.cashTransaction.groupBy({
    by: ["categoryId"],
    where: {
      organizationId: ctx.organizationId,
      status: "POSTED",
      type: filterType,
      occurredAt: {
        gte: startUtc,
        lte: endUtc,
      },
      ...(query.accountId ? { accountId: query.accountId } : {}),
    },
    _sum: { amount: true },
    _count: { _all: true },
  });

  const categoryIds = grouped
    .map((row) => row.categoryId)
    .filter((id): id is string => id !== null);

  const categories =
    categoryIds.length > 0
      ? await prisma.category.findMany({
          where: {
            organizationId: ctx.organizationId,
            id: { in: categoryIds },
          },
          select: { id: true, name: true },
        })
      : [];

  const categoryNameMap = new Map(categories.map((c) => [c.id, c.name]));

  let grandTotal = toDecimal(0);
  const entries = grouped.map((row) => {
    const total = toDecimal(row._sum.amount ? row._sum.amount.toString() : "0");
    grandTotal = addMoney(grandTotal, total);
    const name =
      row.categoryId !== null
        ? (categoryNameMap.get(row.categoryId) ?? "Tanpa Kategori")
        : "Tanpa Kategori";
    return {
      categoryId: row.categoryId,
      name,
      total,
      count: row._count._all,
    };
  });

  const items = entries
    .sort((a, b) => b.total.comparedTo(a.total))
    .map((item) => ({
      categoryId: item.categoryId,
      name: item.name,
      amount: formatMoneyString(item.total),
      count: item.count,
      percentage: grandTotal.gt(0)
        ? item.total.div(grandTotal).times(100).toFixed(1)
        : "0.0",
    }));

  return {
    period: { from: fromDate, to: toDate, timezone: ctx.organization.timezone },
    type: filterType,
    total: formatMoneyString(grandTotal),
    currency: ctx.organization.currency,
    items,
  };
}

export async function getDailyReport(ctx: TenantContext, query: ReportFilterQuery = {}) {
  return getCashflowSeries(ctx, { ...query, granularity: "day" });
}

export async function getMonthlyReport(ctx: TenantContext, query: ReportFilterQuery = {}) {
  return getCashflowSeries(ctx, { ...query, granularity: "month" });
}

export async function getDashboardSummary(
  ctx: TenantContext,
  query: ReportFilterQuery = {}
) {
  const rawAccountId = query.accountId?.trim() || "";
  const selectedAccountId =
    rawAccountId && rawAccountId.toLowerCase() !== "all" ? rawAccountId : null;

  if (selectedAccountId) {
    assertValidUuid(selectedAccountId, "accountId");
  }

  const scopedQuery: ReportFilterQuery = {
    ...query,
    accountId: selectedAccountId,
  };

  // Fetch all accounts once in parallel with independent dashboard queries (Hop 1),
  // then compute current balances and period summary reusing those accounts (Hop 2).
  const [allAccounts, cashflow, expenseByCategory, recentRows] = await Promise.all([
    prisma.cashAccount.findMany({
      where: { organizationId: ctx.organizationId },
      orderBy: [{ isActive: "desc" }, { createdAt: "asc" }],
      select: {
        id: true,
        name: true,
        type: true,
        openingBalance: true,
        openingDate: true,
        isActive: true,
      },
    }),
    getCashflowSeries(ctx, { ...scopedQuery, granularity: "day" }),
    getCategoryBreakdown(ctx, { ...scopedQuery, type: "EXPENSE" }),
    prisma.cashTransaction.findMany({
      where: {
        organizationId: ctx.organizationId,
        ...(selectedAccountId ? { accountId: selectedAccountId } : {}),
      },
      orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
      take: 8,
      select: {
        id: true,
        organizationId: true,
        accountId: true,
        categoryId: true,
        eventId: true,
        type: true,
        amount: true,
        quantity: true,
        unit: true,
        description: true,
        occurredAt: true,
        status: true,
        source: true,
        createdByUserId: true,
        voidedAt: true,
        voidReason: true,
        voidedByUserId: true,
        reversalOfTransactionId: true,
        createdAt: true,
        updatedAt: true,
        account: { select: { id: true, name: true, type: true } },
        category: { select: { id: true, name: true, type: true } },
        event: { select: { id: true, name: true, status: true } },
        createdBy: {
          select: {
            user: {
              select: { id: true, name: true, email: true, avatarStorageKey: true },
            },
          },
        },
        attachments: {
          orderBy: { createdAt: "asc" },
          select: {
            id: true,
            kind: true,
            originalName: true,
            mimeType: true,
            sizeBytes: true,
            createdAt: true,
          },
        },
        reversedBy: { select: { id: true } },
      },
    }),
  ]);

  if (selectedAccountId && !allAccounts.some((acc) => acc.id === selectedAccountId)) {
    throw new AppError(ERROR_CODES.RESOURCE_NOT_FOUND, "Rekening tidak ditemukan.");
  }

  const [balances, summary] = await Promise.all([
    getOrganizationBalances(ctx.organizationId, {
      includeInactive: false,
      accounts: allAccounts,
    }),
    getPeriodSummary(ctx, scopedQuery, { accounts: allAccounts }),
  ]);

  const totalBalance = selectedAccountId
    ? (balances.accounts.find((acc) => acc.id === selectedAccountId)?.currentBalance ??
        "0.00")
    : balances.totalBalance;

  return {
    organization: {
      id: ctx.organization.id,
      name: ctx.organization.name,
      currency: ctx.organization.currency,
      timezone: ctx.organization.timezone,
    },
    selectedAccountId,
    totalBalance,
    accounts: balances.accounts,
    periodSummary: summary,
    cashflow: cashflow.series,
    expenseByCategory: expenseByCategory.items,
    recentTransactions: recentRows.map(serializeTransaction),
  };
}

function escapeCsvCell(value: string): string {
  // Neutralize spreadsheet formula injection
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  if (safe.includes(",") || safe.includes('"') || safe.includes("\n")) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export async function exportTransactionsCsv(
  ctx: TenantContext,
  query: {
    accountId?: string;
    categoryId?: string;
    type?: TransactionType;
    status?: TransactionStatus;
    from?: Date;
    to?: Date;
    search?: string;
  } = {}
): Promise<string> {
  const where: Prisma.CashTransactionWhereInput = {
    organizationId: ctx.organizationId,
    ...(query.accountId ? { accountId: query.accountId } : {}),
    ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    ...(query.type ? { type: query.type } : {}),
    ...(query.status ? { status: query.status } : {}),
    ...(query.from || query.to
      ? {
          occurredAt: {
            ...(query.from ? { gte: query.from } : {}),
            ...(query.to ? { lte: query.to } : {}),
          },
        }
      : {}),
    ...(query.search
      ? {
          OR: [
            { description: { contains: query.search, mode: "insensitive" } },
            { category: { name: { contains: query.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };

  const rows = await prisma.cashTransaction.findMany({
    where,
    orderBy: [{ occurredAt: "desc" }, { createdAt: "desc" }],
    take: 5000,
    select: {
      id: true,
      occurredAt: true,
      type: true,
      status: true,
      amount: true,
      description: true,
      source: true,
      voidReason: true,
      reversalOfTransactionId: true,
      account: { select: { name: true } },
      category: { select: { name: true } },
      createdBy: { select: { user: { select: { name: true, email: true } } } },
    },
  });

  const headers = [
    "ID",
    "Tanggal",
    "Tipe",
    "Status",
    "Nominal",
    "Rekening",
    "Kategori",
    "Deskripsi",
    "Sumber",
    "Pencatat",
    "Alasan Void",
    "Reversal Of",
  ];

  const lines = [headers.join(",")];
  for (const row of rows) {
    lines.push(
      [
        row.id,
        row.occurredAt.toISOString(),
        row.type,
        row.status,
        formatMoneyString(row.amount.toString()),
        row.account.name,
        row.category?.name ?? "",
        row.description,
        row.source,
        row.createdBy.user.name,
        row.voidReason ?? "",
        row.reversalOfTransactionId ?? "",
      ]
        .map((cell) => escapeCsvCell(String(cell)))
        .join(",")
    );
  }

  return lines.join("\n");
}
