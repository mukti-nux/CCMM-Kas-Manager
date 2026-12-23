import { describe, expect, it } from "vitest";
import {
  calculateBalanceFromTotals,
  calculateBalanceFromTransactions,
} from "@/modules/balance/balance-service";

describe("balance calculation formula", () => {
  it("computes opening + POSTED income - POSTED expense", () => {
    const result = calculateBalanceFromTotals("1000000.00", "2500000.00", "750000.00");
    expect(result).toBe("2750000.00");
  });

  it("counts only POSTED transactions and ignores VOIDED transactions", () => {
    const result = calculateBalanceFromTransactions("1000000.00", [
      { type: "INCOME", status: "POSTED", amount: "500000.00" },
      { type: "INCOME", status: "VOIDED", amount: "999999.00" },
      { type: "EXPENSE", status: "POSTED", amount: "125000.50" },
      { type: "EXPENSE", status: "VOIDED", amount: "888888.00" },
    ]);

    expect(result.openingBalance).toBe("1000000.00");
    expect(result.totalIncome).toBe("500000.00");
    expect(result.totalExpense).toBe("125000.50");
    expect(result.closingBalance).toBe("1374999.50");
  });

  it("neutralizes an original POSTED transaction when reversed by an opposite POSTED transaction", () => {
    const result = calculateBalanceFromTransactions("500000.00", [
      { type: "INCOME", status: "POSTED", amount: "200000.00" },
      // Reversal of the mistaken 200k INCOME: opposite POSTED EXPENSE
      { type: "EXPENSE", status: "POSTED", amount: "200000.00" },
    ]);

    expect(result.closingBalance).toBe("500000.00");
  });
});
