import type {
  CashAccountType,
  Prisma,
  PrismaClient,
  TransactionStatus,
  TransactionType,
} from "@prisma/client";
import { prisma } from "@/lib/db";
import { addMoney, formatMoneyString, type MoneyInput, subMoney, toDecimal } from "@/lib/money";

type DbClient = PrismaClient | Prisma.TransactionClient;

export interface CashAccountBalanceInput {
  id: string;
  name: string;
  type: CashAccountType;
  openingBalance: MoneyInput | { toString(): string };
  openingDate: Date;
  isActive: boolean;
}

export interface BalanceTransactionRow {
  type: TransactionType;
  status: TransactionStatus;
  amount: MoneyInput;
}

/**
 * Pure calculation: openingBalance + SUM(POSTED income) - SUM(POSTED expense).
 * Strictly ignores VOIDED transactions. Zero JS float math.
 */
export function calculateBalanceFromTotals(
  openingBalance: MoneyInput,
  totalIncome: MoneyInput,
  totalExpense: MoneyInput
): string {
  const afterIncome = addMoney(openingBalance, totalIncome);
  const closing = subMoney(afterIncome, totalExpense);
  return formatMoneyString(closing);
}

/**
 * Pure calculation from raw transaction rows (useful for unit tests and in-memory reports).
 * Only POSTED transactions affect balance; VOIDED are ignored.
 * Full reversal creates an opposite POSTED transaction which naturally neutralizes the original.
 */
export function calculateBalanceFromTransactions(
  openingBalance: MoneyInput,
  transactions: readonly BalanceTransactionRow[]
): {
  openingBalance: string;
  totalIncome: string;
  totalExpense: string;
  closingBalance: string;
} {
  let income = toDecimal(0);
  let expense = toDecimal(0);

  for (const tx of transactions) {
    if (tx.status !== "POSTED") {
      continue;
    }
    if (tx.type === "INCOME") {
      income = addMoney(income, tx.amount);
    } else if (tx.type === "EXPENSE") {
      expense = addMoney(expense, tx.amount);
    }
  }

  return {
    openingBalance: formatMoneyString(openingBalance),
    totalIncome: formatMoneyString(income),
    totalExpense: formatMoneyString(expense),
    closingBalance: calculateBalanceFromTotals(openingBalance, income, expense),
  };
}

export async function getAccountBalance(
  db: DbClient,
  organizationId: string,
  accountId: string,
  options: { before?: Date; currency?: string } = {}
): Promise<{
  accountId: string;
  openingBalance: string;
  totalIncome: string;
  totalExpense: string;
  amount: string;
  currency: string;
}> {
  const occurredAtFilter = options.before ? { occurredAt: { lt: options.before } } : {};

  const [account, grouped] = await Promise.all([
    db.cashAccount.findFirst({
      where: {
        id: accountId,
        organizationId,
      },
      select: {
        id: true,
        openingBalance: true,
        organization: {
          select: { currency: true },
        },
      },
    }),
    db.cashTransaction.groupBy({
      by: ["type"],
      where: {
        organizationId,
        accountId,
        status: "POSTED",
        ...occurredAtFilter,
      },
      _sum: {
        amount: true,
      },
    }),
  ]);

  if (!account) {
    return {
      accountId,
      openingBalance: "0.00",
      totalIncome: "0.00",
      totalExpense: "0.00",
      amount: "0.00",
      currency: options.currency ?? "IDR",
    };
  }

  let totalIncome = toDecimal(0);
  let totalExpense = toDecimal(0);

  for (const row of grouped) {
    const sumValue = row._sum.amount ? row._sum.amount.toString() : "0";
    if (row.type === "INCOME") {
      totalIncome = addMoney(totalIncome, sumValue);
    } else if (row.type === "EXPENSE") {
      totalExpense = addMoney(totalExpense, sumValue);
    }
  }

  const openingStr = formatMoneyString(account.openingBalance.toString());
  const amount = calculateBalanceFromTotals(openingStr, totalIncome, totalExpense);

  return {
    accountId: account.id,
    openingBalance: openingStr,
    totalIncome: formatMoneyString(totalIncome),
    totalExpense: formatMoneyString(totalExpense),
    amount,
    currency: options.currency ?? account.organization.currency,
  };
}

export async function getOrganizationBalances(
  organizationId: string,
  options: {
    before?: Date;
    includeInactive?: boolean;
    accounts?: readonly CashAccountBalanceInput[];
  } = {},
  db: DbClient = prisma
) {
  const occurredAtFilter = options.before ? { occurredAt: { lt: options.before } } : {};

  const [accounts, grouped] = await Promise.all([
    options.accounts
      ? Promise.resolve(
          options.includeInactive
            ? options.accounts
            : options.accounts.filter((a) => a.isActive)
        )
      : db.cashAccount.findMany({
          where: {
            organizationId,
            ...(options.includeInactive ? {} : { isActive: true }),
          },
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
    db.cashTransaction.groupBy({
      by: ["accountId", "type"],
      where: {
        organizationId,
        status: "POSTED",
        ...occurredAtFilter,
      },
      _sum: {
        amount: true,
      },
    }),
  ]);

  const incomeByAccount = new Map<string, string>();
  const expenseByAccount = new Map<string, string>();

  for (const row of grouped) {
    const sumValue = row._sum.amount ? row._sum.amount.toString() : "0";
    if (row.type === "INCOME") {
      incomeByAccount.set(row.accountId, formatMoneyString(sumValue));
    } else if (row.type === "EXPENSE") {
      expenseByAccount.set(row.accountId, formatMoneyString(sumValue));
    }
  }

  let totalBalance = toDecimal(0);
  const items = accounts.map((acc) => {
    const opening = formatMoneyString(acc.openingBalance.toString());
    const income = incomeByAccount.get(acc.id) ?? "0.00";
    const expense = expenseByAccount.get(acc.id) ?? "0.00";
    const currentBalance = calculateBalanceFromTotals(opening, income, expense);
    totalBalance = addMoney(totalBalance, currentBalance);

    return {
      id: acc.id,
      name: acc.name,
      type: acc.type,
      openingBalance: opening,
      openingDate: acc.openingDate.toISOString(),
      isActive: acc.isActive,
      totalIncome: income,
      totalExpense: expense,
      currentBalance,
    };
  });

  return {
    accounts: items,
    totalBalance: formatMoneyString(totalBalance),
  };
}
