import type { Prisma, TransactionStatus, TransactionType } from "@prisma/client";
import { prisma } from "@/lib/db";
import { addMoney, formatMoneyString, subMoney, toDecimal } from "@/lib/money";
import type { TenantContext } from "@/modules/auth/tenant-guard";
import {
  calculateBalanceFromTotals,
  getOrganizationBalances,
} from "@/modules/balance/balance-service";
import { serializeTransaction } from "@/modules/transactions/transaction-service";

const TIMEZONE_OFFSET_MAP: Record<string, string> = {
  "Asia/Jakarta": "+07:00",
  "Asia/Makassar": "+08:00",
  "Asia/Jayapura": "+09:00",
  UTC: "+00:00",
};

function getTimezoneOffset(timezone: string): string {
  return TIMEZONE_OFFSET_MAP[timezone] ?? "+07:00";
}

function getLocalDateParts(date: Date, timezone: string) {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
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

export async function getPeriodSummary(ctx: TenantContext, query: ReportFilterQuery = {}) {
  const { fromDate, toDate, startUtc, endUtc } = parsePeriodBounds(
    query.from,
    query.to,
    ctx.organization.timezone
  );

  // Opening balance as of just before startUtc
  const balancesBefore = await getOrganizationBalances(ctx.organizationId, {
    before: startUtc,
    includeInactive: true,
  });

  const openingBalance = query.accountId
    ? balancesBefore.accounts.find((a) => a.id === query.accountId)?.currentBalance ??
      "0.00"
    : balancesBefore.totalBalance;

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

  const grouped = await prisma.cashTransaction.groupBy({
    by: ["type"],
    where,
    _sum: { amount: true },
  });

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

  const transactions = await prisma.cashTransaction.findMany({
    where: {
      organizationId: ctx.organizationId,
      status: "POSTED",
      occurredAt: {
        gte: startUtc,
        lte: endUtc,
      },
      ...(query.accountId ? { accountId: query.accountId } : {}),
      ...(query.categoryId ? { categoryId: query.categoryId } : {}),
    },
    orderBy: { occurredAt: "asc" },
    select: {
      type: true,
      amount: true,
      occurredAt: true,
    },
  });

  const bucketMap = new Map<
    string,
    { key: string; income: ReturnType<typeof toDecimal>; expense: ReturnType<typeof toDecimal> }
  >();

  for (const tx of transactions) {
    const parts = getLocalDateParts(tx.occurredAt, ctx.organization.timezone);
    const key =
      granularity === "month" ? `${parts.year}-${parts.month}` : parts.dateStr;

    const current = bucketMap.get(key) ?? {
      key,
      income: toDecimal(0),
      expense: toDecimal(0),
    };

    if (tx.type === "INCOME") {
      current.income = addMoney(current.income, tx.amount.toString());
    } else {
      current.expense = addMoney(current.expense, tx.amount.toString());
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

  const transactions = await prisma.cashTransaction.findMany({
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
    select: {
      amount: true,
      category: {
        select: { id: true, name: true },
      },
    },
  });

  const map = new Map<
    string,
    { categoryId: string | null; name: string; total: ReturnType<typeof toDecimal>; count: number }
  >();
  let grandTotal = toDecimal(0);

  for (const tx of transactions) {
    const key = tx.category?.id ?? "__uncategorized__";
    const name = tx.category?.name ?? "Tanpa Kategori";
    const entry = map.get(key) ?? {
      categoryId: tx.category?.id ?? null,
      name,
      total: toDecimal(0),
      count: 0,
    };
    entry.total = addMoney(entry.total, tx.amount.toString());
    entry.count += 1;
    grandTotal = addMoney(grandTotal, tx.amount.toString());
    map.set(key, entry);
  }

  const items = Array.from(map.values())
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
  const [balances, summary, cashflow, expenseByCategory, recentRows] =
    await Promise.all([
      getOrganizationBalances(ctx.organizationId, { includeInactive: false }),
      getPeriodSummary(ctx, query),
      getCashflowSeries(ctx, { ...query, granularity: "day" }),
      getCategoryBreakdown(ctx, { ...query, type: "EXPENSE" }),
      prisma.cashTransaction.findMany({
        where: { organizationId: ctx.organizationId },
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

  return {
    organization: {
      id: ctx.organization.id,
      name: ctx.organization.name,
      currency: ctx.organization.currency,
      timezone: ctx.organization.timezone,
    },
    totalBalance: balances.totalBalance,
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
