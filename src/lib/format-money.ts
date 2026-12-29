const MONEY_DECIMAL_PLACES = 2;

interface ParsedDecimal {
  isNegative: boolean;
  isZero: boolean;
  intDigits: string;
  fracDigits: string;
}

/**
 * Parses a decimal string or number into normalized unsigned integer/fraction digit strings
 * without importing decimal.js or losing precision on large numbers.
 */
function parseDecimalParts(value: string | number): ParsedDecimal {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error("Nominal uang tidak valid (non-finite).");
    }
  }

  const raw = typeof value === "number" ? value.toString() : value.trim();
  if (!raw) {
    throw new Error("Nominal uang tidak boleh kosong.");
  }

  const match = /^([+-])?(?:(\d+)(?:\.(\d*))?|\.(\d+))(?:[eE]([+-]?\d+))?$/.exec(raw);
  if (!match) {
    throw new Error("Nominal uang tidak valid.");
  }

  const signChar = match[1] ?? "";
  const rawInt = match[2] ?? "";
  const rawFrac = match[3] ?? match[4] ?? "";
  const exponent = match[5] ? parseInt(match[5], 10) : 0;

  const digits = rawInt + rawFrac;
  const decimalPos = rawInt.length + exponent;

  let intDigits: string;
  let fracDigits: string;

  if (decimalPos <= 0) {
    intDigits = "0";
    fracDigits = "0".repeat(-decimalPos) + digits;
  } else if (decimalPos >= digits.length) {
    intDigits = digits + "0".repeat(decimalPos - digits.length);
    fracDigits = "";
  } else {
    intDigits = digits.slice(0, decimalPos);
    fracDigits = digits.slice(decimalPos);
  }

  intDigits = intDigits.replace(/^0+/, "") || "0";
  const isZero = /^0+$/.test(intDigits) && /^0*$/.test(fracDigits);
  const isNegative = signChar === "-";

  return {
    isNegative,
    isZero,
    intDigits,
    fracDigits,
  };
}

/**
 * Adds 1 to an unsigned base-10 digit string.
 */
function incrementDigitString(digits: string): string {
  const chars = digits.split("");
  let carry = 1;
  for (let i = chars.length - 1; i >= 0 && carry > 0; i -= 1) {
    const sum = (chars[i]!.charCodeAt(0) - 48) + carry;
    if (sum >= 10) {
      chars[i] = "0";
      carry = 1;
    } else {
      chars[i] = String.fromCharCode(48 + sum);
      carry = 0;
    }
  }
  return carry > 0 ? `1${chars.join("")}` : chars.join("");
}

/**
 * Rounds unsigned integer + fraction digit strings using ROUND_HALF_UP (matches decimal.js default).
 */
function roundHalfUp(
  intDigits: string,
  fracDigits: string,
  decimalPlaces: number
): { integerPart: string; fractionalPart: string } {
  const paddedFrac = fracDigits.padEnd(decimalPlaces + 1, "0");
  const keptFrac = paddedFrac.slice(0, decimalPlaces);
  const nextDigit = paddedFrac.charCodeAt(decimalPlaces) - 48;

  let combined = intDigits + keptFrac;
  if (nextDigit >= 5) {
    combined = incrementDigitString(combined);
  }

  if (decimalPlaces === 0) {
    return {
      integerPart: combined.replace(/^0+/, "") || "0",
      fractionalPart: "",
    };
  }

  const paddedCombined = combined.padStart(decimalPlaces + 1, "0");
  const splitIdx = paddedCombined.length - decimalPlaces;
  return {
    integerPart: paddedCombined.slice(0, splitIdx).replace(/^0+/, "") || "0",
    fractionalPart: paddedCombined.slice(splitIdx),
  };
}

/**
 * Formats a money value as Indonesian Rupiah (e.g. "Rp 150.000" or "Rp 150.000,50").
 * Zero-dependency client-safe implementation matching src/lib/money.ts byte-for-byte.
 */
export function formatRupiah(
  value: string | number,
  options: { showDecimals?: boolean; showSign?: boolean } = {}
): string {
  const { showDecimals = false, showSign = false } = options;
  const parsed = parseDecimalParts(value);
  const decimalPlaces = showDecimals ? MONEY_DECIMAL_PLACES : 0;
  const { integerPart, fractionalPart } = roundHalfUp(
    parsed.intDigits,
    parsed.fracDigits,
    decimalPlaces
  );

  const groupedInteger = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ".");

  let sign = "";
  if (parsed.isNegative) {
    sign = "-";
  } else if (showSign && !parsed.isZero) {
    sign = "+";
  }

  const formattedNumber =
    showDecimals && fractionalPart ? `${groupedInteger},${fractionalPart}` : groupedInteger;

  return `${sign}Rp ${formattedNumber}`;
}

/**
 * Returns true if the numeric amount is negative (matches Decimal.isNegative()).
 */
export function isNegativeAmount(value: string | number): boolean {
  return parseDecimalParts(value).isNegative;
}

/**
 * Returns true if the numeric amount is strictly greater than 0.
 */
export function isPositiveAmount(value: string | number): boolean {
  const parsed = parseDecimalParts(value);
  return !parsed.isNegative && !parsed.isZero;
}

/**
 * Parses a money string/number into a JS number for non-critical UI display (e.g. progress bar width).
 */
export function parseAmountNumber(value: string | number): number {
  const num = typeof value === "number" ? value : Number(value);
  return Number.isFinite(num) ? num : 0;
}
