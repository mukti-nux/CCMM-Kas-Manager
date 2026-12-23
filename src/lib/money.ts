import Decimal from "decimal.js";

export type MoneyInput = Decimal | string | number | { toString(): string };

const MONEY_DECIMAL_PLACES = 2;

export function toDecimal(value: MoneyInput): Decimal {
  if (value instanceof Decimal) {
    if (!value.isFinite()) {
      throw new Error("Nominal uang tidak valid (non-finite).");
    }
    return value;
  }

  const raw = typeof value === "number" ? value.toString() : value.toString().trim();
  if (!raw) {
    throw new Error("Nominal uang tidak boleh kosong.");
  }

  const parsed = new Decimal(raw);
  if (!parsed.isFinite()) {
    throw new Error("Nominal uang tidak valid (non-finite).");
  }
  return parsed;
}

/**
 * Formats a decimal money value into a fixed 2-decimal string (e.g. "150000.00").
 * Safe for API payloads and DB comparisons without floating point drift.
 */
export function formatMoneyString(value: MoneyInput, decimalPlaces = MONEY_DECIMAL_PLACES): string {
  return toDecimal(value).toFixed(decimalPlaces);
}

/**
 * Adds two decimal money values without JS floating point arithmetic.
 */
export function addMoney(a: MoneyInput, b: MoneyInput): Decimal {
  return toDecimal(a).plus(toDecimal(b));
}

/**
 * Subtracts b from a without JS floating point arithmetic.
 */
export function subMoney(a: MoneyInput, b: MoneyInput): Decimal {
  return toDecimal(a).minus(toDecimal(b));
}

/**
 * Returns true if the money value is strictly greater than 0.
 */
export function isPositiveMoney(value: MoneyInput): boolean {
  return toDecimal(value).gt(0);
}

/**
 * Formats a money value as Indonesian Rupiah (e.g. "Rp 150.000" or "Rp 150.000,50").
 * Pure string manipulation over Decimal — zero JS float math.
 */
export function formatRupiah(
  value: MoneyInput,
  options: { showDecimals?: boolean; showSign?: boolean } = {}
): string {
  const { showDecimals = false, showSign = false } = options;
  const decimal = toDecimal(value);
  const isNegative = decimal.isNegative();
  const abs = decimal.abs();

  const fixed = abs.toFixed(showDecimals ? MONEY_DECIMAL_PLACES : 0);
  const [integerPart = "0", fractionalPart] = fixed.split(".");
  const groupedInteger = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".");

  let sign = "";
  if (isNegative) {
    sign = "-";
  } else if (showSign && decimal.gt(0)) {
    sign = "+";
  }

  const formattedNumber =
    showDecimals && fractionalPart ? `${groupedInteger},${fractionalPart}` : groupedInteger;

  return `${sign}Rp ${formattedNumber}`;
}
