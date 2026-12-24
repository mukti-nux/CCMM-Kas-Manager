export const ERROR_CODES = {
  UNAUTHENTICATED: "UNAUTHENTICATED",
  FORBIDDEN: "FORBIDDEN",
  ORGANIZATION_NOT_FOUND: "ORGANIZATION_NOT_FOUND",
  RESOURCE_NOT_FOUND: "RESOURCE_NOT_FOUND",
  VALIDATION_ERROR: "VALIDATION_ERROR",
  INSUFFICIENT_PERMISSION: "INSUFFICIENT_PERMISSION",
  IDEMPOTENCY_CONFLICT: "IDEMPOTENCY_CONFLICT",
  TRANSACTION_ALREADY_VOIDED: "TRANSACTION_ALREADY_VOIDED",
  TRANSACTION_ALREADY_REVERSED: "TRANSACTION_ALREADY_REVERSED",
  DRAFT_EXPIRED: "DRAFT_EXPIRED",
  DRAFT_ALREADY_CONFIRMED: "DRAFT_ALREADY_CONFIRMED",
  RATE_LIMITED: "RATE_LIMITED",
  STORAGE_NOT_CONFIGURED: "STORAGE_NOT_CONFIGURED",
  INTERNAL_ERROR: "INTERNAL_ERROR",
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

const DEFAULT_STATUS_BY_CODE: Record<ErrorCode, number> = {
  UNAUTHENTICATED: 401,
  FORBIDDEN: 403,
  ORGANIZATION_NOT_FOUND: 404,
  RESOURCE_NOT_FOUND: 404,
  VALIDATION_ERROR: 400,
  INSUFFICIENT_PERMISSION: 403,
  IDEMPOTENCY_CONFLICT: 409,
  TRANSACTION_ALREADY_VOIDED: 409,
  TRANSACTION_ALREADY_REVERSED: 409,
  DRAFT_EXPIRED: 410,
  DRAFT_ALREADY_CONFIRMED: 409,
  RATE_LIMITED: 429,
  STORAGE_NOT_CONFIGURED: 503,
  INTERNAL_ERROR: 500,
};

export interface AppErrorOptions {
  status?: number;
  details?: unknown;
  cause?: unknown;
}

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly status: number;
  public readonly details?: unknown;

  constructor(code: ErrorCode, message: string, options: AppErrorOptions = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = "AppError";
    this.code = code;
    this.status = options.status ?? DEFAULT_STATUS_BY_CODE[code] ?? 500;
    this.details = options.details;
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}
