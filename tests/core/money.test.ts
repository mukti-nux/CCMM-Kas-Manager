import { describe, expect, it } from "vitest";
import {
  addMoney,
  formatMoneyString,
  formatRupiah,
  isPositiveMoney,
  subMoney,
} from "@/lib/money";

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
