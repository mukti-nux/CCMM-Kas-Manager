import { describe, expect, it } from "vitest";
import {
  addMoney,
  formatMoneyString,
  formatRupiah,
  isPositiveMoney,
  subMoney,
} from "@/lib/money";
import {
  formatRupiah as formatRupiahClient,
  isNegativeAmount,
  isPositiveAmount,
  parseAmountNumber,
} from "@/lib/format-money";

describe("money decimal helpers (zero JS float drift)", () => {
  it("avoids classic 0.1 + 0.2 floating point drift", () => {
    const result = addMoney("0.1", "0.2");
    expect(formatMoneyString(result)).toBe("0.30");
  });

  it("handles large monetary subtraction accurately", () => {
    const result = subMoney("999999999999999.99", "0.01");
    expect(formatMoneyString(result)).toBe("999999999999999.98");
  });

  it("validates strictly positive amounts", () => {
    expect(isPositiveMoney("0.01")).toBe(true);
    expect(isPositiveMoney("150000.00")).toBe(true);
    expect(isPositiveMoney("0")).toBe(false);
    expect(isPositiveMoney("0.00")).toBe(false);
    expect(isPositiveMoney("-100")).toBe(false);
  });

  it("formats Indonesian Rupiah cleanly", () => {
    expect(formatRupiah("1500000.00")).toBe("Rp 1.500.000");
    expect(formatRupiah("150000.50", { showDecimals: true })).toBe("Rp 150.000,50");
    expect(formatRupiah("-50000", { showSign: true })).toBe("-Rp 50.000");
    expect(formatRupiah("50000", { showSign: true })).toBe("+Rp 50.000");
  });
});

describe("format-money.ts client parity with money.ts", () => {
  const cases: Array<string | number> = [
    "0",
    "0.00",
    "-0",
    "-0.00",
    0,
    -0,
    "0.4",
    "-0.4",
    "0.5",
    "-0.5",
    "10.5",
    "-10.5",
    "999.99",
    "999.995",
    "-999.995",
    "50000",
    "-50000",
    "150000.50",
    "1500000.00",
    "999999999999999.99",
    "-999999999999999.99",
    "12345678901234567890.45",
    "1e6",
    "1.5e-2",
    1234567.89,
    -1234567.89,
  ];

  const optionSets = [
    {},
    { showDecimals: true },
    { showSign: true },
    { showDecimals: true, showSign: true },
  ];

  it("produces byte-for-byte identical formatRupiah output across edge cases", () => {
    for (const value of cases) {
      for (const options of optionSets) {
        expect(formatRupiahClient(value, options)).toBe(formatRupiah(value, options));
      }
    }
  });

  it("throws on invalid or non-finite inputs like money.ts", () => {
    const invalidInputs: Array<string | number> = ["", "   ", "abc", "12.3.4", "NaN", "Infinity", NaN, Infinity, -Infinity];
    for (const bad of invalidInputs) {
      expect(() => formatRupiahClient(bad)).toThrow();
      expect(() => formatRupiah(bad)).toThrow();
    }
  });

  it("provides accurate display helpers", () => {
    expect(isNegativeAmount("-10")).toBe(true);
    expect(isNegativeAmount("0")).toBe(false);
    expect(isNegativeAmount("10")).toBe(false);
    expect(isPositiveAmount("0.01")).toBe(true);
    expect(isPositiveAmount("0")).toBe(false);
    expect(isPositiveAmount("-5")).toBe(false);
    expect(parseAmountNumber("1234.5")).toBe(1234.5);
    expect(parseAmountNumber("invalid")).toBe(0);
  });
});
